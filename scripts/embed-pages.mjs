import { readFile, writeFile } from "node:fs/promises";
import { createEncoder } from "../dist-pages/runtime/embeddings.mjs";

const [input, output] = process.argv.slice(2);
const encode = await createEncoder((name) =>
  readFile("dist-pages/runtime/" + name),
);
const vectors = [];
for (const passage of JSON.parse(await readFile(input, "utf8"))) {
  vectors.push(Buffer.from((await encode(passage)).buffer));
}
await writeFile(output, Buffer.concat(vectors));
