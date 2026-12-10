import { app } from "./app.js";
import { config } from "./config.js";

app.listen(config.BACKEND_PORT, () => console.log(`API listening on ${config.BACKEND_PORT}`));
