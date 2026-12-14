// Divoom's lookup service: it lists the Divoom devices on the same home
// network as whoever asks (matched by the home's internet address), so the
// app can find the Pixoo even if the router gives it a new address.
// Used by the app at startup (on the phone, or through the dev server).

export const DIVOOM_LOOKUP_URL = "https://app.divoom-gz.com/Device/ReturnSameLANDevice";

type DivoomDevice = { DeviceName?: string; Hardware?: unknown; DevicePrivateIP?: string };

// A home-network address like 192.168.1.23 (also 10.x.x.x and 172.16-31.x.x),
// which is where a Pixoo always is.
export const isHomeNetworkIp = (ip: unknown): ip is string => {
  if (typeof ip !== "string" || !/^\d{1,3}(\.\d{1,3}){3}$/.test(ip)) return false;
  const [a, b, c, d] = ip.split(".").map(Number);
  if ([a, b, c, d].some((n) => n > 255)) return false;
  return a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31);
};

// Picks the Pixoo's address out of Divoom's answer, or null if there isn't one.
// Prefers a device named "Pixoo", in case there are other Divoom gadgets.
export const pickPixooIp = (answer: unknown): string | null => {
  const list = (answer as { DeviceList?: DivoomDevice[] } | null)?.DeviceList;
  if (!Array.isArray(list)) return null;
  const usable = list.filter((d) => isHomeNetworkIp(d.DevicePrivateIP));
  const pixoo = usable.find((d) => /pixoo/i.test(d.DeviceName ?? "")) ?? usable[0];
  return pixoo?.DevicePrivateIP ?? null;
};
