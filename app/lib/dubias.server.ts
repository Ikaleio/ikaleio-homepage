import { zstdDecompressSync } from "node:zlib";
import { cached } from "~/lib/cached.server";
import snapshot from "~/lib/dubias-fingerprints.json";

export interface DubiasFingerprint {
  model: string;
  /** How many times the model wrote each number from 1 to 355. */
  counts: number[];
  /** One of its replies in the reference library, in order. */
  reply: number[];
}

async function download(path: string) {
  const res = await fetch(`https://lm.ikale.io/data/${path}`, {
    signal: AbortSignal.timeout(3000),
  });
  if (!res.ok) throw new Error(`${path}: ${res.status} ${res.statusText}`);
  return res;
}

async function loadFingerprints(): Promise<DubiasFingerprint[]> {
  const manifest: Record<string, { parts: string[] }> = await (
    await download("manifest.json")
  ).json();
  const parts = await Promise.all(
    manifest["bank_index.json"].parts.map(async (part) =>
      Buffer.from(await (await download(`chunks/${part}`)).arrayBuffer())
    )
  );
  const index: { models: Array<{ id: string; counts: number[] }> } = JSON.parse(
    zstdDecompressSync(Buffer.concat(parts)).toString()
  );

  // The snapshot picks the models, their order and their replies. A model that left the library keeps
  // its old counts.
  return snapshot.map((saved) => {
    const latest = index.models.find(({ id }) => id === saved.model);
    return latest ? { ...saved, counts: latest.counts } : saved;
  });
}

export const fetchFingerprints = cached("Dubias fingerprints", loadFingerprints, snapshot);
