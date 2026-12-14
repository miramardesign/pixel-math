import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { Capacitor } from "@capacitor/core";
import { SIZE, OP_COLORS, renderFrame, type Scene } from "./frame";
import { MAX_ANSWER_DIGITS, OPS, QUESTIONS_PER_ROUND, makeRound, type Op, type Problem } from "./math";
import { PixooScreen, findPixoo, getPixooIp, savePixooIp, showClock, startupLookup, testPixooAt } from "./pixoo";
import { click, fanfare, oops, unlockAudio, yay } from "./sound";

// How long the check mark, or the right answer after a wrong one, stays up.
const RIGHT_MS = 1200;
const WRONG_MS = 2500;
// The score stays up this long, then it's back to the menu.
const SCORE_MS = 8000;
// With no taps for this long, the Pixoo goes back to its clock. The next tap
// brings the game back.
const IDLE_TO_CLOCK_MS = 20 * 60 * 1000;
// The settings and stop buttons have to be held this long, so a quick tap
// from a small finger doesn't open them.
const HOLD_MS = 2000;
// While asking for the Pixoo's address, keep trying Divoom's lookup this often.
const SETUP_RETRY_MS = 10_000;

// On the phone the Pixoo is the screen. In a desktop browser, show a copy
// of its picture too, to try things without looking up at the Pixoo.
const SHOW_PREVIEW = !Capacitor.isNativePlatform();

const css = (rgb: readonly number[]) => `rgb(${rgb.join(",")})`;

type Game =
  | { kind: "menu" }
  | {
      kind: "round";
      op: Op;
      problems: Problem[];
      index: number;
      typed: string;
      right: number;
      feedback: "right" | "wrong" | null;
    }
  | { kind: "score"; op: Op; right: number };

export default function App() {
  const [pixoo, setPixoo] = useState<"looking" | "found" | "ask">("looking");
  const [overlay, setOverlay] = useState<"settings" | "address" | null>(null);
  const [game, setGame] = useState<Game>({ kind: "menu" });

  useEffect(() => {
    void startupLookup.then((ip) => setPixoo(ip ? "found" : "ask"));
  }, []);

  if (pixoo === "ask") {
    return <PixooSetup onDone={() => setPixoo("found")} keepLooking />;
  }
  return (
    <>
      <div hidden={overlay !== null}>
        <Play game={game} setGame={setGame} onSettings={() => setOverlay("settings")} />
      </div>
      {overlay === "settings" && (
        <Settings onChangePixoo={() => setOverlay("address")} onClose={() => setOverlay(null)} />
      )}
      {overlay === "address" && (
        <PixooSetup
          onDone={() => setOverlay("settings")}
          onCancel={() => setOverlay("settings")}
          keepLooking={false}
        />
      )}
    </>
  );
}

// What the Pixoo shows for the game's current state.
const sceneFor = (game: Game): Scene => {
  switch (game.kind) {
    case "menu":
      return { kind: "menu" };
    case "score":
      return { kind: "score", score: game.right, total: QUESTIONS_PER_ROUND, op: game.op };
    case "round": {
      const problem = game.problems[game.index];
      if (game.feedback) return { kind: game.feedback, problem };
      return {
        kind: "question",
        problem,
        number: game.index + 1,
        total: game.problems.length,
        typed: game.typed,
      };
    }
  }
};

// The game on the phone, and keeping the Pixoo's picture in step with it.
function Play({
  game,
  setGame,
  onSettings,
}: {
  game: Game;
  setGame: Dispatch<SetStateAction<Game>>;
  onSettings: () => void;
}) {
  const [pixooError, setPixooError] = useState<string | null>(null);
  const screen = useRef<PixooScreen>(null);
  screen.current ??= new PixooScreen(setPixooError);
  const preview = useRef<HTMLCanvasElement>(null);

  // Back to the Pixoo's clock when nobody has played for a while; any tap
  // brings the game back.
  const lastTap = useRef(performance.now());
  const showingClock = useRef(false);
  const latestFrame = useRef<Uint8Array>(null);
  useEffect(() => {
    const onTap = () => {
      lastTap.current = performance.now();
      if (showingClock.current) {
        showingClock.current = false;
        screen.current!.redraw(latestFrame.current!);
      }
    };
    window.addEventListener("pointerdown", onTap);
    const timer = setInterval(() => {
      if (showingClock.current || performance.now() - lastTap.current < IDLE_TO_CLOCK_MS) return;
      showingClock.current = true;
      showClock().catch((error) => setPixooError(String(error)));
    }, 15_000);
    return () => {
      window.removeEventListener("pointerdown", onTap);
      clearInterval(timer);
    };
  }, []);

  // Draw the Pixoo whenever its picture changes.
  const frame = renderFrame(sceneFor(game));
  const frameKey = frame.join(",");
  latestFrame.current = frame;
  useEffect(() => {
    if (showingClock.current) return;
    screen.current!.show(frame);
    const canvas = preview.current?.getContext("2d");
    if (canvas) {
      const image = canvas.createImageData(SIZE, SIZE);
      for (let i = 0; i < SIZE * SIZE; i++) {
        image.data.set(frame.subarray(i * 3, i * 3 + 3), i * 4);
        image.data[i * 4 + 3] = 255;
      }
      canvas.putImageData(image, 0, 0);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [frameKey]);

  // After the check mark (or the right answer), move on to the next problem,
  // or to the score after the last one.
  const feedback = game.kind === "round" ? game.feedback : null;
  const index = game.kind === "round" ? game.index : -1;
  useEffect(() => {
    if (!feedback) return;
    const timer = setTimeout(
      () =>
        setGame((g) => {
          if (g.kind !== "round") return g;
          if (g.index + 1 < g.problems.length) return { ...g, index: g.index + 1, typed: "", feedback: null };
          fanfare();
          return { kind: "score", op: g.op, right: g.right };
        }),
      feedback === "right" ? RIGHT_MS : WRONG_MS
    );
    return () => clearTimeout(timer);
  }, [feedback, index, setGame]);

  // The score stays up for a while, then it's back to the menu.
  const onScore = game.kind === "score";
  useEffect(() => {
    if (!onScore) return;
    const timer = setTimeout(() => setGame({ kind: "menu" }), SCORE_MS);
    return () => clearTimeout(timer);
  }, [onScore, setGame]);

  const start = (op: Op) => {
    unlockAudio();
    setGame({ kind: "round", op, problems: makeRound(op), index: 0, typed: "", right: 0, feedback: null });
  };

  const key = (k: string) => {
    setGame((g) => {
      if (g.kind !== "round" || g.feedback) return g;
      if (k === "⌫") return { ...g, typed: g.typed.slice(0, -1) };
      if (k === "✓") {
        if (!g.typed) return g;
        const correct = Number(g.typed) === g.problems[g.index].answer;
        if (correct) yay();
        else oops();
        return { ...g, feedback: correct ? "right" : "wrong", right: g.right + (correct ? 1 : 0) };
      }
      if (g.typed.length >= MAX_ANSWER_DIGITS) return g;
      return { ...g, typed: g.typed === "0" ? k : g.typed + k };
    });
    click();
  };

  return (
    <main>
      <div className="display-and-controls">
        {SHOW_PREVIEW && <canvas ref={preview} width={SIZE} height={SIZE} className="preview" />}
        {game.kind === "menu" && <Menu onPick={start} />}
        {game.kind === "round" && <Round game={game} onKey={key} />}
        {game.kind === "score" && <Score game={game} onDone={() => setGame({ kind: "menu" })} />}
      </div>
      {pixooError && <p className="error">{pixooError}</p>}
      <footer className="hold-bar">
        {game.kind === "round" && <HoldButton label="■ Hold to stop" onHeld={() => setGame({ kind: "menu" })} />}
        <HoldButton label="⚙ Hold for settings" onHeld={onSettings} />
      </footer>
    </main>
  );
}

// The four big buttons: + − on top, × ÷ below.
function Menu({ onPick }: { onPick: (op: Op) => void }) {
  return (
    <div className="menu">
      {OPS.map((op) => (
        <button
          key={op}
          style={{ borderColor: css(OP_COLORS[op]), color: css(OP_COLORS[op]) }}
          onClick={() => onPick(op)}
        >
          {op === "-" ? "−" : op}
        </button>
      ))}
    </div>
  );
}

const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "⌫", "0", "✓"];

// The number pad, with the answer so far above it. (The problem itself is
// on the Pixoo.) A big check mark or cross covers it after each answer.
function Round({ game, onKey }: { game: Extract<Game, { kind: "round" }>; onKey: (k: string) => void }) {
  const color = css(OP_COLORS[game.op]);
  return (
    <div className="round">
      <div className="answer-line">
        <span className="count">
          {game.index + 1} / {game.problems.length}
        </span>
        <span className="typed" style={{ borderColor: color }}>
          {game.typed || " "}
        </span>
      </div>
      <div className="keypad">
        {KEYS.map((k) => (
          <button
            key={k}
            className={k === "✓" ? "enter" : k === "⌫" ? "back" : ""}
            style={k === "✓" ? { background: color, borderColor: color } : undefined}
            onPointerDown={() => onKey(k)}
          >
            {k}
          </button>
        ))}
      </div>
      {game.feedback && (
        <div className={`feedback ${game.feedback}`}>
          {game.feedback === "right" ? "✓" : (
            <>
              ✗<small>{game.problems[game.index].answer}</small>
            </>
          )}
        </div>
      )}
    </div>
  );
}

function Score({ game, onDone }: { game: Extract<Game, { kind: "score" }>; onDone: () => void }) {
  const stars = Math.round((game.right / QUESTIONS_PER_ROUND) * 5);
  return (
    <div className="score">
      <div className="big" style={{ color: css(OP_COLORS[game.op]) }}>
        {game.right}
        <small> / {QUESTIONS_PER_ROUND}</small>
      </div>
      <div className="stars">
        {"★".repeat(stars)}
        <span>{"★".repeat(5 - stars)}</span>
      </div>
      <button onClick={onDone}>OK</button>
    </div>
  );
}

// For grown-ups: the Pixoo's address, and putting it back on its clock.
function Settings({ onChangePixoo, onClose }: { onChangePixoo: () => void; onClose: () => void }) {
  const [clock, setClock] = useState<string | null>(null);
  return (
    <main>
      <div className="setup settings">
        <h1>⚙ Settings · Ajustes</h1>

        <h2>Pixoo</h2>
        <p>
          Address: <b>{getPixooIp() ?? "not found yet"}</b>
        </p>
        <button className="secondary" onClick={onChangePixoo}>
          Change the Pixoo's address
        </button>
        <button
          className="secondary"
          onClick={() => {
            setClock("…");
            showClock().then(
              () => setClock("🕒 ✓"),
              (error) => setClock(String(error))
            );
          }}
        >
          Put the Pixoo back on its clock
        </button>
        {clock && <p className="muted">{clock}</p>}

        <button onClick={onClose}>Back to the game</button>
      </div>
    </main>
  );
}

// Asks for the Pixoo's address, with directions for finding it, and checks
// there's a Pixoo answering there before saving it.
function PixooSetup({
  onDone,
  onCancel,
  keepLooking,
}: {
  onDone: () => void;
  onCancel?: () => void;
  keepLooking: boolean;
}) {
  const [ip, setIp] = useState(getPixooIp() ?? "");
  const changing = !keepLooking;
  const [status, setStatus] = useState<"idle" | "testing" | string>("idle");
  const failed = !["idle", "testing"].includes(status);

  // Divoom's lookup may just have hiccuped: keep trying it in the background,
  // and carry on by ourselves if it finds the Pixoo.
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    if (!keepLooking) return;
    let stopped = false;
    const timer = setInterval(() => {
      void findPixoo().then((found) => {
        if (found && !stopped) done.current();
      });
    }, SETUP_RETRY_MS);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [keepLooking]);

  const save = async (skipTest = false) => {
    const address = ip.trim();
    if (!skipTest) {
      setStatus("testing");
      try {
        await testPixooAt(address);
      } catch (error) {
        setStatus(error instanceof Error ? error.message : String(error));
        return;
      }
    }
    savePixooIp(address);
    onDone();
  };

  return (
    <main>
      <form
        className="setup"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <h1>Where's the Pixoo?</h1>
        <p>
          {changing ? "Type in" : "The app couldn't find the Pixoo by itself. Type in"} its
          address on your Wi-Fi. It looks like <b>192.168.1.23</b>.
        </p>
        <ol>
          <li>Open the <b>Divoom</b> app on a phone.</li>
          <li>Tap your Pixoo, then its <b>settings</b> (⚙).</li>
          <li>Look for the device information or Wi-Fi section, which shows the <b>IP address</b>.</li>
        </ol>
        <p className="muted">
          Can't find it there? Your Wi-Fi router's list of connected devices
          shows it too: look for "Pixoo".
        </p>
        <input
          value={ip}
          onChange={(e) => {
            setIp(e.target.value);
            setStatus("idle");
          }}
          inputMode="decimal"
          placeholder="192.168.1.23"
          autoFocus
        />
        <button type="submit" disabled={status === "testing" || !ip.trim()}>
          {status === "testing" ? "Checking…" : "Save"}
        </button>
        {failed && (
          <>
            <p className="error">{status}</p>
            <button type="button" className="secondary" onClick={() => void save(true)}>
              Use it anyway
            </button>
          </>
        )}
        {onCancel && (
          <button type="button" className="secondary" onClick={onCancel}>
            Cancel
          </button>
        )}
      </form>
    </main>
  );
}

// A button that only acts once it's been held down for a while. A bar fills
// up while it's held; letting go early cancels it.
function HoldButton({ label, onHeld }: { label: string; onHeld: () => void }) {
  const [holding, setHolding] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(null);
  const start = () => {
    setHolding(true);
    timer.current = setTimeout(() => {
      setHolding(false);
      onHeld();
    }, HOLD_MS);
  };
  const stop = () => {
    setHolding(false);
    if (timer.current) clearTimeout(timer.current);
  };
  return (
    <button
      className={`hold${holding ? " holding" : ""}`}
      onPointerDown={start}
      onPointerUp={stop}
      onPointerLeave={stop}
      onPointerCancel={stop}
      onContextMenu={(e) => e.preventDefault()}
    >
      <span className="fill" style={{ transitionDuration: holding ? `${HOLD_MS}ms` : "0ms" }} />
      {label}
    </button>
  );
}
