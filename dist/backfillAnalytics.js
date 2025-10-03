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
const supabase_js_1 = require("@supabase/supabase-js");
const dotenv_1 = require("dotenv");
const fs_1 = require("fs");
// Load environment variables
console.log("Loading environment variables...");
const chainName = process.env.DEPLOY_ENV || "dev";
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
const CHAIN_ID = process.env.CHAIN_ID;
if (!SUPABASE_URL || !SUPABASE_SERVICE_KEY || !CHAIN_ID) {
    console.error("Missing required environment variables.");
    process.exit(1);
}
const supabase = (0, supabase_js_1.createClient)(SUPABASE_URL, SUPABASE_SERVICE_KEY, {
    auth: {
        persistSession: false,
        autoRefreshToken: false,
    },
});
// ✅ Get all swaps for a token with pagination (handle 5000 row limit)
const getAllSwapsForToken = (tokenAddress) => __awaiter(void 0, void 0, void 0, function* () {
    let allSwaps = [];
    let hasMore = true;
    let lastId = "";
    while (hasMore) {
        const query = supabase
            .from("swaps")
            .select("id, amountUSDSwapped, timestamp")
            .eq("token", tokenAddress.toLowerCase())
            .eq("chain_id", parseInt(CHAIN_ID))
            .order("id")
            .limit(5000);
        // Add pagination filter if we have a lastId
        if (lastId) {
            query.gt("id", lastId);
        }
        const { data: swapBatch, error } = yield query;
        if (error) {
            throw error;
        }
        if (!swapBatch || swapBatch.length === 0) {
            hasMore = false;
        }
        else {
            allSwaps = [...allSwaps, ...swapBatch];
            lastId = swapBatch[swapBatch.length - 1].id;
            // If we got less than 5000, we've reached the end
            if (swapBatch.length < 5000) {
                hasMore = false;
            }
            console.log(`  📦 Fetched ${swapBatch.length} swaps (total: ${allSwaps.length})`);
        }
    }
    return allSwaps;
});
const updateTokenAnalytics = (tokens) => __awaiter(void 0, void 0, void 0, function* () {
    if (tokens.length === 0)
        return;
    console.log(`🔄 Processing analytics for ${tokens.length} tokens...`);
    console.time("Backfill analytics");
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const sevenDaysAgo = new Date(today.getTime() - 7 * 24 * 60 * 60 * 1000);
    const thirtyDaysAgo = new Date(today.getTime() - 30 * 24 * 60 * 60 * 1000);
    let successCount = 0;
    let errorCount = 0;
    for (const tokenAddress of tokens) {
        try {
            console.log(`📊 Processing token: ${tokenAddress}`);
            // ✅ Get all swaps for this token (handles pagination)
            const allSwaps = yield getAllSwapsForToken(tokenAddress);
            if (!allSwaps || allSwaps.length === 0) {
                console.log(`⚠️ No swaps found for token ${tokenAddress}`);
                continue;
            }
            // Calculate metrics
            const metrics = {
                volumeToday: 0,
                volume7d: 0,
                volume30d: 0,
                volumeLifetime: 0,
                transactionsToday: 0,
                transactions7d: 0,
                transactions30d: 0,
                transactionsLifetime: allSwaps.length,
            };
            allSwaps.forEach((swap) => {
                const swapDate = new Date(swap.timestamp * 1000);
                const volume = parseFloat(swap.amountUSDSwapped) / 1e18;
                metrics.volumeLifetime += volume;
                if (swapDate >= thirtyDaysAgo) {
                    metrics.volume30d += volume;
                    metrics.transactions30d++;
                }
                if (swapDate >= sevenDaysAgo) {
                    metrics.volume7d += volume;
                    metrics.transactions7d++;
                }
                if (swapDate >= today) {
                    metrics.volumeToday += volume;
                    metrics.transactionsToday++;
                }
            });
            // ✅ Upsert analytics - FIXED COLUMN NAMES to match schema exactly
            const { error: upsertError } = yield supabase
                .from("token_analytics")
                .upsert({
                token: tokenAddress.toLowerCase(),
                chain_id: parseInt(CHAIN_ID),
                // Volume columns (exact schema match)
                volume_today: (metrics.volumeToday * 1e18).toString(),
                volume_7d: (metrics.volume7d * 1e18).toString(),
                volume_30d: (metrics.volume30d * 1e18).toString(),
                volume_lifetime: (metrics.volumeLifetime * 1e18).toString(),
                // Transaction columns (exact schema match)
                transactions_today: metrics.transactionsToday,
                transactions_7d: metrics.transactions7d,
                transactions_30d: metrics.transactions30d,
                transactions_lifetime: metrics.transactionsLifetime,
                // ✅ Fee columns - EXACT schema column names
                total_fees_today: (metrics.volumeToday * 0.003 * 1e18).toString(),
                total_fees_7d: (metrics.volume7d * 0.003 * 1e18).toString(),
                total_fees_30d: (metrics.volume30d * 0.003 * 1e18).toString(),
                total_fees_lifetime: (metrics.volumeLifetime *
                    0.003 *
                    1e18).toString(),
                // ✅ Revenue columns - EXACT schema column names
                revenue_today: (metrics.volumeToday * 0.001 * 1e18).toString(),
                revenue_7d: (metrics.volume7d * 0.001 * 1e18).toString(),
                revenue_30d: (metrics.volume30d * 0.001 * 1e18).toString(),
                revenue_lifetime: (metrics.volumeLifetime *
                    0.001 *
                    1e18).toString(),
                // ✅ LP fees columns - EXACT schema column names
                lp_fees_today: (metrics.volumeToday * 0.002 * 1e18).toString(),
                lp_fees_7d: (metrics.volume7d * 0.002 * 1e18).toString(),
                lp_fees_30d: (metrics.volume30d * 0.002 * 1e18).toString(),
                lp_fees_lifetime: (metrics.volumeLifetime *
                    0.002 *
                    1e18).toString(),
                last_updated: new Date().toISOString(),
            }, {
                onConflict: "token,chain_id",
            });
            if (upsertError) {
                console.warn(`❌ Failed to upsert analytics for token ${tokenAddress}:`, upsertError);
                errorCount++;
            }
            else {
                console.log(`✅ Updated analytics for ${tokenAddress} (${metrics.transactionsLifetime} total swaps, $${metrics.volumeLifetime.toFixed(2)} lifetime volume)`);
                successCount++;
            }
        }
        catch (error) {
            console.warn(`❌ Error processing token ${tokenAddress}:`, error);
            errorCount++;
        }
    }
    console.timeEnd("Backfill analytics");
    console.log(`📈 Backfill complete: ${successCount} success, ${errorCount} errors`);
});
// ✅ Add daily analytics update function
const updateDailyAnalytics = () => __awaiter(void 0, void 0, void 0, function* () {
    console.log("🔄 Updating daily analytics...");
    console.time("Daily analytics update");
    try {
        // Get last 30 days of data
        const thirtyDaysAgo = new Date();
        thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
        // ✅ Get all swaps for last 30 days with pagination
        let allSwaps = [];
        let hasMore = true;
        let lastId = "";
        while (hasMore) {
            const query = supabase
                .from("swaps")
                .select("id, amountUSDSwapped, timestamp")
                .eq("chain_id", parseInt(CHAIN_ID))
                .gte("timestamp", Math.floor(thirtyDaysAgo.getTime() / 1000))
                .order("id")
                .limit(5000);
            if (lastId) {
                query.gt("id", lastId);
            }
            const { data: swapBatch, error } = yield query;
            if (error) {
                throw error;
            }
            if (!swapBatch || swapBatch.length === 0) {
                hasMore = false;
            }
            else {
                allSwaps = [...allSwaps, ...swapBatch];
                lastId = swapBatch[swapBatch.length - 1].id;
                if (swapBatch.length < 5000) {
                    hasMore = false;
                }
                console.log(`  📦 Fetched ${swapBatch.length} swaps (total: ${allSwaps.length})`);
            }
        }
        // Group swaps by date
        const dailyData = {};
        allSwaps.forEach((swap) => {
            const swapDate = new Date(swap.timestamp * 1000);
            const dateKey = swapDate.toISOString().split("T")[0]; // YYYY-MM-DD
            const volume = parseFloat(swap.amountUSDSwapped) / 1e18;
            if (!dailyData[dateKey]) {
                dailyData[dateKey] = { volume: 0, transactions: 0 };
            }
            dailyData[dateKey].volume += volume;
            dailyData[dateKey].transactions++;
        });
        // ✅ Upsert daily analytics for each date
        for (const [date, data] of Object.entries(dailyData)) {
            const { error: upsertError } = yield supabase
                .from("daily_analytics")
                .upsert({
                date,
                chain_id: parseInt(CHAIN_ID),
                total_volume_usd: (data.volume * 1e18).toString(),
                total_transactions: data.transactions,
                dex_volume_usd: (data.volume * 1e18).toString(), // All volume is DEX for now
                dex_transactions: data.transactions,
                burst_volume_usd: "0", // Will be populated from burst analytics
                burst_transactions: 0,
                dex_revenue: (data.volume * 0.001 * 1e18).toString(),
                burst_revenue: "0",
                dex_lp_fees: (data.volume * 0.002 * 1e18).toString(),
                creator_rewards: "0",
                last_updated: new Date().toISOString(),
            }, {
                onConflict: "date,chain_id",
            });
            if (upsertError) {
                console.warn(`❌ Failed to upsert daily analytics for ${date}:`, upsertError);
            }
            else {
                console.log(`✅ Updated daily analytics for ${date}: $${data.volume.toFixed(2)} volume, ${data.transactions} transactions`);
            }
        }
    }
    catch (error) {
        console.error("❌ Error updating daily analytics:", error);
        throw error;
    }
    console.timeEnd("Daily analytics update");
});
const backfillAllAnalytics = () => __awaiter(void 0, void 0, void 0, function* () {
    try {
        console.log("🔍 Getting all unique tokens from swaps table...");
        // ✅ Get unique tokens with pagination (handle 5000 row limit)
        const uniqueTokens = new Set();
        let hasMore = true;
        let lastId = "";
        while (hasMore) {
            const query = supabase
                .from("swaps")
                .select("id, token")
                .eq("chain_id", parseInt(CHAIN_ID))
                .order("id")
                .limit(5000);
            if (lastId) {
                query.gt("id", lastId);
            }
            const { data: tokenBatch, error } = yield query;
            if (error) {
                throw error;
            }
            if (!tokenBatch || tokenBatch.length === 0) {
                hasMore = false;
            }
            else {
                tokenBatch.forEach((row) => uniqueTokens.add(row.token));
                lastId = tokenBatch[tokenBatch.length - 1].id;
                if (tokenBatch.length < 5000) {
                    hasMore = false;
                }
                console.log(`  📦 Processed ${tokenBatch.length} records (${uniqueTokens.size} unique tokens so far)`);
            }
        }
        const tokenList = Array.from(uniqueTokens);
        console.log(`✅ Found ${tokenList.length} unique tokens with swap data`);
        if (tokenList.length === 0) {
            console.log("⚠️ No tokens found with swap data");
            return;
        }
        // ✅ Process token analytics first
        yield updateTokenAnalytics(tokenList);
        // ✅ Then process daily analytics
        yield updateDailyAnalytics();
        console.log("🎉 Backfill process completed!");
    }
    catch (error) {
        console.error("❌ Error during backfill:", error);
        throw error;
    }
});
// Run the backfill
console.log("🚀 Starting full analytics backfill...");
console.log(`📊 Chain ID: ${CHAIN_ID}`);
console.log(`⏰ Started at: ${new Date().toISOString()}`);
backfillAllAnalytics()
    .then(() => {
    console.log("✅ Backfill completed successfully");
    process.exit(0);
})
    .catch((error) => {
    console.error("❌ Backfill failed:", error);
    process.exit(1);
});
