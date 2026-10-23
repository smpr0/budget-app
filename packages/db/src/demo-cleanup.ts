import "./load-env";

import { db } from "./client";
import { deleteExpiredDemoUsers } from "./demo";

// Run on a schedule (hourly is plenty) once the app is deployed; `demo.start` also does it each time the demo starts.
const deleted = await deleteExpiredDemoUsers(db, new Date());
process.stdout.write(`Deleted ${deleted} expired demo users.\n`);
process.exit(0);
