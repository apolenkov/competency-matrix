// Removes the folder of a training database, so the next start fills it anew.
import { rm } from "node:fs/promises";
import path from "node:path";

const KEEPER = ".artifacts";

const folder = path.resolve(process.argv[2] ?? `${KEEPER}/training-db`);
// Only local output may go: a wrong path must not take anything else.
const [top, inner] = path.relative(process.cwd(), folder).split(path.sep);
if (top !== KEEPER || inner === undefined) throw new Error(`${folder} is not inside ${KEEPER}`);
await rm(folder, { recursive: true, force: true });
