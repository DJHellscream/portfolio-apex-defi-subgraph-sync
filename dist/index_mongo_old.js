"use strict";
var __awaiter = (this && this.__awaiter) || function (thisArg, _arguments, P, generator) {
    function adopt(value) { return value instanceof P ? value : new P(function (resolve) { resolve(value); }); }
    return new (P || (P = Promise))(function (resolve, reject) {
        function fulfilled(value) { try { step(generator.next(value)); } catch (e) { reject(e); } }
        function rejected(value) { try { step(generator["throw"](value)); } catch (e) { reject(e); } }
        function step(result) { result.done ? resolve(result.value) : adopt(result.value).then(fulfilled, rejected); }
        step((generator = generator.apply(thisArg, _arguments || [])).next());
    });
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.chainName = void 0;
const mongodb_1 = require("mongodb");
const dotenv_1 = require("dotenv");
const querySubgraph_1 = require("./querySubgraph");
const trackLastProcessed_1 = require("./trackLastProcessed");
const fs_1 = require("fs");
// Determine which .env file to load based on the DEPLOY_ENV environment variable
console.log("Loading environment variables...");
console.log("DEPLOY_ENV:", process.env.DEPLOY_ENV);
const chainName = process.env.DEPLOY_ENV || "dev"; // default to 'dev'
exports.chainName = chainName;
const envFilePath = `.env.${chainName}`;
// Check if the specified .env file exists
if ((0, fs_1.existsSync)(envFilePath)) {
    (0, dotenv_1.config)({ path: envFilePath });
    console.log(`Loaded environment variables from ${envFilePath}`);
}
else {
    console.error(`Environment file ${envFilePath} does not exist.`);
    process.exit(1); // Exit the application with an error code
}
// MongoDB connection parameters
const dbName = process.env.MONGO_DB;
const mongoURL = process.env.MONGO_URL;
const SUBGRAPH_URL = process.env.SUBGRAPH_URL;
const INTERVAL = process.env.INTERVAL || 10000; // Default interval of 10 seconds
if (!dbName || !mongoURL || !SUBGRAPH_URL || !INTERVAL) {
    console.error("Missing required environment variables.");
    process.exit(1); // Exit the application with an error code
}
console.info("==== MongoDB URL:", mongoURL);
console.info("==== MongoDB Database:", dbName);
console.info("==== Subgraph URL:", SUBGRAPH_URL);
console.info("==== Polling Interval:", INTERVAL);
const candlesCollectionName = "Candles";
const swapsCollectionName = "Swaps";
const candlesIndex = { token: 1, period: 1, time: -1 };
const candlesIndexName = "tokenPeriodTime_idx";
const swapsIndex = { token: 1, blockNumber: -1, index: -1 };
const swapsIndexName = "tokenBlockIndex_idx";
const client = new mongodb_1.MongoClient(mongoURL);
let isRunning = false;
// Function to insert data into MongoDB
const insertDataIntoMongoDB = (candles, swaps) => __awaiter(void 0, void 0, void 0, function* () {
    try {
        yield client.connect();
        const db = client.db(dbName);
        const tokensCandlesCollection = db.collection(candlesCollectionName);
        const tokensSwapsCollection = db.collection(swapsCollectionName);
        // Prepare data for Tokens + Candles
        // Flatten the array of candles across all tokens
        let tokensCandlesData = [];
        // Check if the subgraph data contains tokens and candles
        if (candles.length > 0)
            tokensCandlesData = candles.map((candle) => {
                return {
                    _id: candle.id,
                    id: candle.id,
                    token: candle.token.id,
                    period: candle.period,
                    time: candle.time,
                    // AVAX prices (existing)
                    open: candle.open,
                    high: candle.high,
                    low: candle.low,
                    close: candle.close,
                    // USD prices (ADD THESE)
                    openUSD: candle.openUSD,
                    highUSD: candle.highUSD,
                    lowUSD: candle.lowUSD,
                    closeUSD: candle.closeUSD,
                    // Existing volume fields
                    tokenVolume: candle.tokenTotalAmount,
                    nativeVolume: candle.nativeTotalAmount,
                    usdVolume: candle.usdTotalAmount, // Also add USD volume
                    lastBlock: candle.lastBlock,
                };
            });
        // Prepare data for Tokens + Swaps
        // Flatten the array of swaps across all tokens
        let tokensSwapsData = [];
        // Check if the subgraph data contains tokens and swaps
        if (swaps.length > 0)
            tokensSwapsData = swaps.map((swap) => {
                return {
                    _id: swap.id,
                    id: swap.id,
                    token: swap.token.id,
                    sender: swap.sender,
                    price: swap.price,
                    priceUSD: swap.priceUSD,
                    amountTokenSwapped: swap.amountTokenSwapped,
                    amountNativeSwapped: swap.amountNativeSwapped,
                    amountUSDSwapped: swap.amountUSDSwapped,
                    type: swap.type,
                    timestamp: swap.timestamp,
                    blockNumber: swap.blockNumber,
                    index: swap.index,
                };
            });
        // Upsert data into respective collections using bulkWrite
        if (tokensCandlesData.length > 0) {
            // get a list of unique tokens
            const tokens = new Set(tokensCandlesData.map((candle) => candle.token));
            const tokensString = Array.from(tokens).join(", ");
            console.time("Upserting candle data into MongoDB");
            console.log("Upserting candles for tokens:", tokensString);
            const candleBulkOps = tokensCandlesData.map((candle) => ({
                updateOne: {
                    filter: { _id: candle._id },
                    update: { $set: candle },
                    upsert: true,
                },
            }));
            yield tokensCandlesCollection.bulkWrite(candleBulkOps);
            console.timeEnd("Upserting candle data into MongoDB");
        }
        if (tokensSwapsData.length > 0) {
            const tokens = new Set(tokensSwapsData.map((swap) => swap.token));
            const tokensString = Array.from(tokens).join(", ");
            console.time("Upserting swap data into MongoDB");
            console.log("Upserting swaps for tokens:", tokensString);
            const swapBulkOps = tokensSwapsData.map((swap) => ({
                updateOne: {
                    filter: { _id: swap._id },
                    update: { $set: swap },
                    upsert: true,
                },
            }));
            yield tokensSwapsCollection.bulkWrite(swapBulkOps);
            console.timeEnd("Upserting swap data into MongoDB");
        }
        yield createIndexIfNeeded(tokensCandlesCollection, candlesIndex, candlesIndexName);
        yield createIndexIfNeeded(tokensSwapsCollection, swapsIndex, swapsIndexName);
    }
    catch (error) {
        throw error;
    }
});
function createIndexIfNeeded(collection, indexField, indexName) {
    return __awaiter(this, void 0, void 0, function* () {
        const indexExists = yield collection.indexExists(indexName);
        // If the index does not exist, create it
        if (!indexExists) {
            yield collection.createIndex(indexField, { name: indexName });
            console.log("Index created:", indexName, indexField);
        }
        else {
            console.log("Index already exists:", indexName, indexField);
        }
    });
}
function cleanup() {
    return __awaiter(this, void 0, void 0, function* () {
        try {
            yield client.close();
        }
        catch (error) {
            console.error("Failed to close MongoDB connection", error);
        }
        finally {
            console.log("Shutdown process complete, exiting now");
            process.exit(0); // Ensure the process exits cleanly
        }
    });
}
process.on("SIGINT", () => __awaiter(void 0, void 0, void 0, function* () {
    console.log("Received SIGINT, shutting down gracefully");
    yield cleanup();
}));
process.on("SIGTERM", () => __awaiter(void 0, void 0, void 0, function* () {
    console.log("Received SIGTERM, shutting down gracefully");
    yield cleanup();
}));
process.on("uncaughtException", (error) => __awaiter(void 0, void 0, void 0, function* () {
    console.error("Uncaught Exception:", error);
    yield cleanup();
}));
// Optional: handle promise rejections
process.on("unhandledRejection", (reason, promise) => __awaiter(void 0, void 0, void 0, function* () {
    console.error("Unhandled Rejection at:", promise, "reason:", reason);
    yield cleanup();
}));
// Main function to initiate data insertion
const main = () => __awaiter(void 0, void 0, void 0, function* () {
    var _a, _b, _c;
    if (isRunning) {
        console.log("Previous execution still running, skipping this interval.");
        return;
    }
    isRunning = true;
    let previous = (0, trackLastProcessed_1.readLastProcessed)(chainName);
    const lastCandleBlock = (_a = previous.lastCandleBlock) !== null && _a !== void 0 ? _a : 0;
    const lastSwapBlock = (_b = previous.lastSwapBlock) !== null && _b !== void 0 ? _b : 0;
    const lastSwapIndex = (_c = previous.lastSwapIndex) !== null && _c !== void 0 ? _c : 0;
    try {
        const subgraphData = yield (0, querySubgraph_1.querySubgraph)(SUBGRAPH_URL, lastCandleBlock, lastSwapBlock, lastSwapIndex);
        if (!subgraphData) {
            console.log("No new data fetched from the subgraph.");
            return;
        }
        yield insertDataIntoMongoDB(subgraphData.candles, subgraphData.swaps);
        const data = subgraphData; // Assuming data parsing follows the structure of the subgraph response
        // Update last processed data if new data was fetched
        if ((data && data.candles.length > 0) || data.swaps.length > 0) {
            const maxCandleBlock = Math.max(...data.candles.map((candle) => candle.lastBlock));
            const maxSwapBlock = Math.max(...data.swaps.map((swap) => swap.blockNumber));
            const maxSwapIndex = Math.max(...data.swaps.map((swap) => swap.blockNumber === maxSwapBlock ? swap.index : -1));
            (0, trackLastProcessed_1.writeLastProcessed)(chainName, {
                lastCandleBlock: maxCandleBlock === -Infinity ? lastCandleBlock : maxCandleBlock,
                lastSwapBlock: maxSwapBlock === -Infinity ? lastSwapBlock : maxSwapBlock,
                lastSwapIndex: maxSwapIndex === -Infinity ? lastSwapIndex : maxSwapIndex,
            });
        }
    }
    catch (error) {
        console.error("An error occurred during upsertion:", error);
    }
    finally {
        isRunning = false;
    }
});
// Execute the main function
setInterval(main, INTERVAL);
