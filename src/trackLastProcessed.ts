import fs from "fs";
import path from "path";

interface LastProcessed {
  lastCandleBlock: number;
  lastSwapBlock: number;
  lastSwapIndex: number;
}

export function readLastProcessed(chain: string): LastProcessed {
  try {
    const lastProcessedPath = path.resolve(
      __dirname,
      "lastProcessed." + chain + ".json"
    );
    if (fs.existsSync(lastProcessedPath)) {
      const data = fs.readFileSync(lastProcessedPath, "utf-8");
      return JSON.parse(data);
    } else {
      // Create the file with default values if it does not exist
      const defaultData: LastProcessed = {
        lastCandleBlock: 0,
        lastSwapBlock: 0,
        lastSwapIndex: 0,
      };
      writeLastProcessed(chain, defaultData);
      return defaultData;
    }
  } catch (error) {
    console.error("Failed to read last processed data:", error);
    // Return defaults if an error occurs
    return { lastCandleBlock: 0, lastSwapBlock: 0, lastSwapIndex: 0 };
  }
}

export function writeLastProcessed(chain: string, data: LastProcessed): void {
  try {
    const lastProcessedPath = path.resolve(
      __dirname,
      "lastProcessed." + chain + ".json"
    );
    fs.writeFileSync(lastProcessedPath, JSON.stringify(data, null, 2), "utf-8");
    console.log("Successfully updated last processed data.");
  } catch (error) {
    console.error("Failed to write last processed data:", error);
  }
}
