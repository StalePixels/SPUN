import { loadConfig, startServer } from "../../vendor/NBNtools/server/src/index.js";
import { Addresses, mysqlAddressStore } from "./addresses.js";
import { hideMacsInLog, nbnidCheck, nbnidSettings } from "./nbnid.js";
import { mysqlCatalogue } from "./mysqlCatalogue.js";
import { spunServer } from "./SPUNServer.js";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  throw new Error("Missing environment variable DATABASE_URL. See .env.example.");
}

const nbnid = nbnidSettings(process.env);
hideMacsInLog();
const addresses = new Addresses(mysqlAddressStore(databaseUrl));
await addresses.start();
const server = spunServer(mysqlCatalogue(databaseUrl), nbnid && nbnidCheck(nbnid), addresses);
addresses.watch(startServer(server, loadConfig(), addresses));
