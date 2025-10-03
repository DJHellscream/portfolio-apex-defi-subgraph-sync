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
const supabase_js_1 = require("@supabase/supabase-js");
const dotenv_1 = require("dotenv");
const querySubgraph_1 = require("./querySubgraph");
const trackLastProcessed_1 = require("./trackLastProcessed");
const fs_1 = require("fs");
// Environment setup (unchanged)
console.log("Loading environment variables...");
console.log("DEPLOY_ENV:", process.env.DEPLOY_ENV);
const chainName = process.env.DEPLOY_ENV || "dev";
exports.chainName = chainName;
const envFilePath = `.env.${chainName}`;
if ((0, fs_1.existsSync)(envFilePath)) {
    (0, dotenv_1.config)({ path: envFilePath });
    console.log(`Loaded environment variables from ${envFilePath}`);
}
else {
    console.error(`Environment file ${envFilePath} does not exist.`);
    process.exit(1);
}
const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const SUBGRAPH_URL = process.env.SUBGRAPH_URL;
const INTERVAL = parseInt(process.env.INTERVAL || "10000");
const CHAIN_ID = process.env.CHAIN_ID;
if (!SUPABASE_URL || !SUPABASE_SERVICE_KEY || !SUBGRAPH_URL || !CHAIN_ID) {
    console.error("Missing required environment variables.");
    process.exit(1);
}
console.info("==== Supabase URL:", SUPABASE_URL);
console.info("==== Chain ID:", CHAIN_ID);
console.info("==== Subgraph URL:", SUBGRAPH_URL);
console.info("==== Polling Interval:", INTERVAL);
const supabase = (0, supabase_js_1.createClient)(SUPABASE_URL, SUPABASE_SERVICE_KEY, {
    auth: {
        persistSession: false,
        autoRefreshToken: false,
    },
    db: {
        schema: "public",
    },
});
let isRunning = false;
const updateDailyAnalytics = () => __awaiter(void 0, void 0, void 0, function* () {
    const nowUTC = new Date();
    const todayUTC = new Date(Date.UTC(nowUTC.getUTCFullYear(), nowUTC.getUTCMonth(), nowUTC.getUTCDate()));
    const todayStr = todayUTC.toISOString().split("T")[0];
    const startOfDayUTC = new Date(todayStr + "T00:00:00.000Z");
    const endOfDayUTC = new Date(todayStr + "T23:59:59.999Z");
    const startTimestamp = Math.floor(startOfDayUTC.getTime() / 1000);
    const endTimestamp = Math.floor(endOfDayUTC.getTime() / 1000);
    let daySwaps = [];
    let hasMore = true;
    let lastId = "";
    while (hasMore) {
        const query = supabase
            .from("swaps")
            .select("id, amountUSDSwapped, timestamp")
            .eq("chain_id", parseInt(CHAIN_ID))
            .gte("timestamp", startTimestamp)
            .lte("timestamp", endTimestamp)
            .order("id")
            .limit(5000);
        if (lastId)
            query.gt("id", lastId);
        const { data: swapBatch, error } = yield query;
        if (error)
            throw error;
        if (!swapBatch || swapBatch.length === 0) {
            hasMore = false;
        }
        else {
            daySwaps = [...daySwaps, ...swapBatch];
            lastId = swapBatch[swapBatch.length - 1].id;
            if (swapBatch.length < 5000)
                hasMore = false;
        }
    }
    const dayVolume = daySwaps.reduce((acc, swap) => acc + parseFloat(swap.amountUSDSwapped) / 1e18, 0);
    const dayTransactions = daySwaps.length;
    yield supabase.from("daily_analytics").upsert({
        date: todayStr,
        chain_id: parseInt(CHAIN_ID),
        total_volume_usd: (dayVolume * 1e18).toString(),
        total_transactions: dayTransactions,
        dex_volume_usd: (dayVolume * 1e18).toString(),
        dex_transactions: dayTransactions,
        burst_volume_usd: "0",
        burst_transactions: 0,
        dex_revenue: (dayVolume * 0.001 * 1e18).toString(),
        burst_revenue: "0",
        dex_lp_fees: (dayVolume * 0.002 * 1e18).toString(),
        creator_rewards: "0",
        last_updated: new Date().toISOString(),
    }, { onConflict: "date,chain_id" });
    console.log(`📊 Daily analytics updated: $${dayVolume.toFixed(2)}, ${dayTransactions} txns`);
});
// ✅ CORE SYNC FUNCTIONS (unchanged)
const upsertCandlesData = (candles) => __awaiter(void 0, void 0, void 0, function* () {
    if (candles.length === 0)
        return;
    console.time("Upserting candle data into Supabase");
    const candlesData = candles.map((candle) => ({
        id: candle.id,
        token: candle.token.id,
        chain_id: parseInt(CHAIN_ID),
        time: parseInt(candle.time),
        period: parseInt(candle.period),
        open: candle.open,
        high: candle.high,
        low: candle.low,
        close: candle.close,
        openUSD: candle.openUSD,
        highUSD: candle.highUSD,
        lowUSD: candle.lowUSD,
        closeUSD: candle.closeUSD,
        nativeVolume: candle.nativeTotalAmount,
        tokenVolume: candle.tokenTotalAmount,
        usdVolume: candle.usdTotalAmount,
        lastBlock: parseInt(candle.lastBlock),
    }));
    const BATCH_SIZE = 1000;
    for (let i = 0; i < candlesData.length; i += BATCH_SIZE) {
        const batch = candlesData.slice(i, i + BATCH_SIZE);
        const { error } = yield supabase.from("candles").upsert(batch, {
            onConflict: "id",
            ignoreDuplicates: false,
        });
        if (error) {
            console.error("Error upserting candles batch:", error);
            throw error;
        }
    }
    const tokens = new Set(candlesData.map((candle) => candle.token));
    const tokensString = Array.from(tokens).join(", ");
    console.log("Upserted candles for tokens:", tokensString);
    console.timeEnd("Upserting candle data into Supabase");
});
const upsertSwapsData = (swaps) => __awaiter(void 0, void 0, void 0, function* () {
    if (swaps.length === 0)
        return [];
    console.time("Upserting swap data into Supabase");
    const swapsData = swaps.map((swap) => ({
        id: swap.id,
        token: swap.token.id,
        chain_id: parseInt(CHAIN_ID),
        timestamp: parseInt(swap.timestamp),
        blockNumber: parseInt(swap.blockNumber),
        index: parseInt(swap.index),
        sender: swap.sender,
        type: swap.type,
        price: swap.price,
        priceUSD: swap.priceUSD,
        amountNativeSwapped: swap.amountNativeSwapped,
        amountTokenSwapped: swap.amountTokenSwapped,
        amountUSDSwapped: swap.amountUSDSwapped,
    }));
    const BATCH_SIZE = 1000;
    for (let i = 0; i < swapsData.length; i += BATCH_SIZE) {
        const batch = swapsData.slice(i, i + BATCH_SIZE);
        const { error } = yield supabase.from("swaps").upsert(batch, {
            onConflict: "id",
            ignoreDuplicates: false,
        });
        if (error) {
            console.error("Error upserting swaps batch:", error);
            throw error;
        }
    }
    const tokens = new Set(swapsData.map((swap) => swap.token));
    const tokensString = Array.from(tokens).join(", ");
    console.log("Upserted swaps for tokens:", tokensString);
    console.timeEnd("Upserting swap data into Supabase");
    return Array.from(tokens);
});
const insertDataIntoSupabase = (candles, swaps) => __awaiter(void 0, void 0, void 0, function* () {
    // 1. Process core data
    yield upsertCandlesData(candles);
    yield upsertSwapsData(swaps);
    // 2. Update daily analytics only
    if (swaps.length > 0) {
        try {
            console.log("📊 Updating daily analytics...");
            yield updateDailyAnalytics(); // Keep this for charts
            console.log("✅ Daily analytics updated successfully");
        }
        catch (error) {
            console.warn("⚠️ Daily analytics update failed:", error instanceof Error ? error.message : "Unknown error");
        }
    }
});
// Rest of the script (signal handlers, main function, etc.) unchanged...
function cleanup() {
    return __awaiter(this, void 0, void 0, function* () {
        try {
            console.log("Cleanup complete");
        }
        catch (error) {
            console.error("Failed during cleanup:", error);
        }
        finally {
            console.log("Shutdown process complete, exiting now");
            process.exit(0);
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
process.on("unhandledRejection", (reason, promise) => __awaiter(void 0, void 0, void 0, function* () {
    console.error("Unhandled Rejection at:", promise, "reason:", reason);
    yield cleanup();
}));
const main = () => __awaiter(void 0, void 0, void 0, function* () {
    var _a, _b, _c;
    console.log(`🔄 [${new Date().toISOString()}] Starting sync cycle...`);
    if (isRunning) {
        console.log("Previous execution still running, skipping this interval.");
        return;
    }
    isRunning = true;
    let previous = (0, trackLastProcessed_1.readLastProcessed)(chainName);
    const lastCandleBlock = (_a = previous.lastCandleBlock) !== null && _a !== void 0 ? _a : 0;
    const lastSwapBlock = (_b = previous.lastSwapBlock) !== null && _b !== void 0 ? _b : 0;
    const lastSwapIndex = (_c = previous.lastSwapIndex) !== null && _c !== void 0 ? _c : 0;
    console.log(`📊 Last processed: CandleBlock=${lastCandleBlock}, SwapBlock=${lastSwapBlock}, SwapIndex=${lastSwapIndex}`);
    try {
        console.log("🔍 Querying subgraph for new data...");
        const subgraphData = yield (0, querySubgraph_1.querySubgraph)(SUBGRAPH_URL, lastCandleBlock, lastSwapBlock, lastSwapIndex);
        if (!subgraphData) {
            console.log("❌ No new data fetched from the subgraph.");
            return;
        }
        console.log(`✅ Found ${subgraphData.candles.length} candles and ${subgraphData.swaps.length} swaps`);
        yield insertDataIntoSupabase(subgraphData.candles, subgraphData.swaps);
        const data = subgraphData;
        if ((data && data.candles.length > 0) || data.swaps.length > 0) {
            const maxCandleBlock = data.candles.length > 0
                ? Math.max(...data.candles.map((candle) => candle.lastBlock))
                : lastCandleBlock;
            const maxSwapBlock = data.swaps.length > 0
                ? Math.max(...data.swaps.map((swap) => swap.blockNumber))
                : lastSwapBlock;
            const maxSwapIndex = data.swaps.length > 0
                ? Math.max(...data.swaps.map((swap) => swap.blockNumber === maxSwapBlock ? swap.index : -1))
                : lastSwapIndex;
            console.log(`💾 Updating last processed: CandleBlock=${maxCandleBlock}, SwapBlock=${maxSwapBlock}, SwapIndex=${maxSwapIndex}`);
            (0, trackLastProcessed_1.writeLastProcessed)(chainName, {
                lastCandleBlock: maxCandleBlock === -Infinity ? lastCandleBlock : maxCandleBlock,
                lastSwapBlock: maxSwapBlock === -Infinity ? lastSwapBlock : maxSwapBlock,
                lastSwapIndex: maxSwapIndex === -Infinity ? lastSwapIndex : maxSwapIndex,
            });
            console.log("✅ Successfully updated last processed data.");
        }
        console.log(`✅ [${new Date().toISOString()}] Sync cycle completed successfully`);
    }
    catch (error) {
        console.error(`❌ [${new Date().toISOString()}] An error occurred during upsertion:`, error);
    }
    finally {
        isRunning = false;
        console.log(`⏰ [${new Date().toISOString()}] Next sync in ${INTERVAL / 1000} seconds`);
    }
});
console.log("🚀 Starting Supabase upserter with incremental analytics...");
console.log(`⏱️  Will sync every ${INTERVAL}ms (${INTERVAL / 1000} seconds)`);
main().then(() => {
    console.log("🔄 Setting up interval timer...");
    setInterval(() => {
        console.log(`\n⏰ [${new Date().toISOString()}] Interval triggered`);
        main();
    }, INTERVAL);
});
