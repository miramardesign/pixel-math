import { Capacitor, CapacitorHttp } from "@capacitor/core";
import { DIVOOM_LOOKUP_URL, isHomeNetworkIp, pickPixooIp } from "./divoom";
import { SIZE } from "./frame";

const TIMEOUT_MS = 5000;
const NATIVE = Capacitor.isNativePlatform();

type Reply = { status: number; data: unknown };

// Posts JSON. On the phone it goes out directly (natively, so the browser's
// rules about other sites don't apply). In a desktop browser it goes through
// the dev server, which forwards it (see vite.config.ts).
const post = async (target: "lookup" | { ip: string }, body: unknown): Promise<Reply> => {
  let reply: Reply;
  if (NATIVE) {
    const response = await CapacitorHttp.post({
      url: target === "lookup" ? DIVOOM_LOOKUP_URL : `http://${target.ip}/post`,
      headers: { "Content-Type": "application/json" },
      data: body,
      connectTimeout: TIMEOUT_MS,
      readTimeout: TIMEOUT_MS,
    });
    reply = { status: response.status, data: response.data };
  } else {
    const response = await fetch(target === "lookup" ? "/api/divoom-lookup" : `/api/pixoo/${target.ip}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS + 1000),
    });
    reply = { status: response.status, data: await response.text() };
  }
  if (typeof reply.data === "string") reply.data = JSON.parse(reply.data || "null");
  return reply;
};

// The Pixoo's address: found by Divoom's lookup, or typed in on the setup
// screen. It's remembered on the phone, never written into the app itself.
const SAVED_KEY = "pixoo-ip";
let pixooIp: string | null = localStorage.getItem(SAVED_KEY);

export const getPixooIp = () => pixooIp;

export const savePixooIp = (ip: string) => {
  pixooIp = ip;
  localStorage.setItem(SAVED_KEY, ip);
};

// Look the Pixoo up again after a failed send, but not more often than this.
const RELOOKUP_MS = 30_000;
let lastLookup = 0;
let lookup: Promise<string | null> | null = null;

// Asks Divoom's lookup service where the Pixoo is, and remembers the answer.
// If the lookup fails (no internet, Divoom down), keeps the remembered
// address. Resolves to the address to use, or null if there's none at all.
// Divoom's lookup now and then answers with an empty list even when the
// Pixoo is there, so it's asked a few times before giving up.
const LOOKUP_TRIES = 3;
const LOOKUP_RETRY_MS = 2000;

export const findPixoo = () => {
  lookup ??= (async () => {
    lastLookup = Date.now();
    try {
      for (let attempt = 1; attempt <= LOOKUP_TRIES; attempt++) {
        try {
          const found = pickPixooIp((await post("lookup", {})).data);
          if (found) {
            savePixooIp(found);
            console.log(`Pixoo: Divoom's lookup found it at ${found}`);
            return pixooIp;
          }
          console.warn(`Pixoo: Divoom's lookup found nothing (try ${attempt} of ${LOOKUP_TRIES})`);
        } catch (error) {
          console.warn(`Pixoo: Divoom's lookup failed (try ${attempt} of ${LOOKUP_TRIES}): ${error}`);
        }
        if (attempt < LOOKUP_TRIES) await new Promise((r) => setTimeout(r, LOOKUP_RETRY_MS));
      }
      console.warn(`Pixoo: giving up on the lookup for now, using ${pixooIp}`);
      return pixooIp;
    } finally {
      lookup = null;
    }
  })();
  return lookup;
};

// Started as soon as the app opens.
export const startupLookup = findPixoo();

type PixooCommand = { Command: string } & Record<string, unknown>;

// Sends one command to the Pixoo, by default at the remembered address.
// Command reference: https://doc.divoom-gz.com/web/#/12?page_id=219
const sendToPixoo = async (payload: PixooCommand, ip = pixooIp) => {
  if (!ip) throw new Error("The Pixoo's address isn't set yet.");
  let reply: Reply;
  try {
    reply = await post({ ip }, payload);
  } catch {
    throw new Error(`Can't reach the Pixoo at ${ip}. Is it on, and on the same Wi-Fi?`);
  }
  if (reply.status !== 200) {
    throw new Error(`Can't reach the Pixoo at ${ip} (error ${reply.status}).`);
  }
  // The Pixoo answers {"error_code": 0} when a command works.
  const code = (reply.data as { error_code?: unknown } | null)?.error_code;
  if (typeof code === "number" && code !== 0) {
    throw new Error(`The Pixoo rejected "${payload.Command}" (error_code ${code}).`);
  }
};

// Checks there's a Pixoo answering at an address typed in on the setup screen.
export const testPixooAt = async (ip: string) => {
  if (!isHomeNetworkIp(ip)) throw new Error("That doesn't look like a home Wi-Fi address (like 192.168.1.23).");
  await sendToPixoo({ Command: "Channel/GetIndex" }, ip);
};

// Puts the Pixoo back on its normal clock face.
export const showClock = async () => {
  await startupLookup;
  await sendToPixoo({ Command: "Channel/SetIndex", SelectIndex: 0 });
};

const toBase64 = (bytes: Uint8Array) => {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000)
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
};

// The Pixoo ignores a picture whose PicID it has already seen, and gets slow
// if the IDs climb too high, so the counter is reset every so often.
const RESET_EVERY = 32;

// Shows pictures on the Pixoo, one at a time. If pictures arrive faster than
// the Pixoo takes them, only the newest waiting one is sent.
export class PixooScreen {
  private waiting: Uint8Array | null = null;
  private busy = false;
  private picId = 0;

  private onResult: (error: string | null) => void;

  constructor(onResult: (error: string | null) => void) {
    this.onResult = onResult;
  }

  show(pixels: Uint8Array) {
    this.waiting = pixels;
    if (!this.busy) void this.drain();
  }

  // Sends the picture again even if it hasn't changed, starting the picture
  // count over (used after the Pixoo has been showing something else).
  redraw(pixels: Uint8Array) {
    this.picId = 0;
    this.show(pixels);
  }

  private async drain() {
    this.busy = true;
    await startupLookup;
    while (this.waiting) {
      const pixels = this.waiting;
      this.waiting = null;
      try {
        if (this.picId === 0 || this.picId >= RESET_EVERY) {
          await sendToPixoo({ Command: "Draw/ResetHttpGifId" });
          this.picId = 0;
        }
        this.picId += 1;
        await sendToPixoo({
          Command: "Draw/SendHttpGif",
          PicNum: 1,
          PicWidth: SIZE,
          PicOffset: 0,
          PicID: this.picId,
          PicSpeed: 1000,
          PicData: toBase64(pixels),
        });
        this.onResult(null);
      } catch (error) {
        this.picId = 0;
        // The Pixoo may have a new address; look again (now and then).
        if (Date.now() - lastLookup > RELOOKUP_MS) await findPixoo();
        this.onResult(error instanceof Error ? error.message : String(error));
      }
    }
    this.busy = false;
  }
}
