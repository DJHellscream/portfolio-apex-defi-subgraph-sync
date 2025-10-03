"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.writeLastProcessed = exports.readLastProcessed = void 0;
const fs_1 = __importDefault(require("fs"));
const path_1 = __importDefault(require("path"));
function readLastProcessed(chain) {
    try {
        const lastProcessedPath = path_1.default.resolve(__dirname, "lastProcessed." + chain + ".json");
        if (fs_1.default.existsSync(lastProcessedPath)) {
            const data = fs_1.default.readFileSync(lastProcessedPath, "utf-8");
            return JSON.parse(data);
        }
        else {
            // Create the file with default values if it does not exist
            const defaultData = {
                lastCandleBlock: 0,
                lastSwapBlock: 0,
                lastSwapIndex: 0,
            };
            writeLastProcessed(chain, defaultData);
            return defaultData;
        }
    }
    catch (error) {
        console.error("Failed to read last processed data:", error);
        // Return defaults if an error occurs
        return { lastCandleBlock: 0, lastSwapBlock: 0, lastSwapIndex: 0 };
    }
}
exports.readLastProcessed = readLastProcessed;
function writeLastProcessed(chain, data) {
    try {
        const lastProcessedPath = path_1.default.resolve(__dirname, "lastProcessed." + chain + ".json");
        fs_1.default.writeFileSync(lastProcessedPath, JSON.stringify(data, null, 2), "utf-8");
        console.log("Successfully updated last processed data.");
    }
    catch (error) {
        console.error("Failed to write last processed data:", error);
    }
}
exports.writeLastProcessed = writeLastProcessed;
