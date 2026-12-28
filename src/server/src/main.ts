import { startServer } from "../../vendor/NBNtools/server/src/index.js";
import { hideMacsInLog, nbnidCheck, nbnidSettings } from "./nbnid.js";
import { mysqlCatalogue } from "./mysqlCatalogue.js";
import { spunServer } from "./SPUNServer.js";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  throw new Error("Missing environment variable DATABASE_URL. See .env.example.");
}

const nbnid = nbnidSettings(process.env);
hideMacsInLog();
startServer(spunServer(mysqlCatalogue(databaseUrl), nbnid && nbnidCheck(nbnid)));
