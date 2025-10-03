"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || function (mod) {
    if (mod && mod.__esModule) return mod;
    var result = {};
    if (mod != null) for (var k in mod) if (k !== "default" && Object.prototype.hasOwnProperty.call(mod, k)) __createBinding(result, mod, k);
    __setModuleDefault(result, mod);
    return result;
};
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
// migrate-to-supabase.ts
const supabase_js_1 = require("@supabase/supabase-js");
const fs = __importStar(require("fs"));
const supabaseUrl = process.env.SUPABASE_URL;
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!supabaseUrl || !supabaseServiceKey) {
    console.error("❌ Missing Supabase environment variables");
    process.exit(1);
}
const supabase = (0, supabase_js_1.createClient)(supabaseUrl, supabaseServiceKey);
const BATCH_SIZE = 1000; // Insert 1000 records at a time
const CHAIN_ID = 43114; // Avalanche
const TEST_MODE = true; // 🧪 Enable test mode for single record testing
function migrateCandles() {
    return __awaiter(this, void 0, void 0, function* () {
        console.log("🕯️ Starting candles migration...");
        try {
            const rawData = fs.readFileSync("./apex-candles-avax.Candles.json", "utf8");
            const mongoCandles = JSON.parse(rawData);
            // 🧪 Test mode: only take the first record
            const candlesToMigrate = TEST_MODE
                ? mongoCandles.slice(0, 1)
                : mongoCandles;
            console.log(`Found ${mongoCandles.length} total candles`);
            console.log(`${TEST_MODE ? "🧪 TEST MODE: " : ""}Processing ${candlesToMigrate.length} candles`);
            // Transform MongoDB format to Supabase format
            const supabaseCandles = candlesToMigrate.map((candle) => ({
                id: candle._id,
                token: candle.token.toLowerCase(),
                chain_id: CHAIN_ID,
                time: candle.time,
                period: candle.period,
                open: candle.open,
                high: candle.high,
                low: candle.low,
                close: candle.close,
                openUSD: candle.openUSD,
                highUSD: candle.highUSD,
                lowUSD: candle.lowUSD,
                closeUSD: candle.closeUSD,
                nativeVolume: candle.nativeVolume,
                tokenVolume: candle.tokenVolume,
                usdVolume: candle.usdVolume,
                lastBlock: candle.lastBlock,
            }));
            // 🧪 In test mode, log the first record for inspection
            if (TEST_MODE && supabaseCandles.length > 0) {
                console.log("📋 Sample candle record:", JSON.stringify(supabaseCandles[0], null, 2));
            }
            // Insert in batches
            for (let i = 0; i < supabaseCandles.length; i += BATCH_SIZE) {
                const batch = supabaseCandles.slice(i, i + BATCH_SIZE);
                const { error } = yield supabase.from("candles").insert(batch);
                if (error) {
                    console.error(`❌ Error inserting candles batch ${Math.floor(i / BATCH_SIZE) + 1}:`, error);
                    throw error;
                }
                const progress = Math.floor(((i + batch.length) / supabaseCandles.length) * 100);
                console.log(`✅ Candles batch ${Math.floor(i / BATCH_SIZE) + 1}/${Math.ceil(supabaseCandles.length / BATCH_SIZE)} complete (${progress}%)`);
                // Small delay to avoid rate limits
                yield new Promise((resolve) => setTimeout(resolve, 100));
            }
            console.log("🎉 Candles migration complete!");
        }
        catch (error) {
            console.error("💥 Candles migration failed:", error);
            throw error;
        }
    });
}
function migrateSwaps() {
    return __awaiter(this, void 0, void 0, function* () {
        console.log("💱 Starting swaps migration...");
        try {
            const rawData = fs.readFileSync("./apex-candles-avax.Swaps.json", "utf8");
            const mongoSwaps = JSON.parse(rawData);
            // 🧪 Test mode: only take the first record
            const swapsToMigrate = TEST_MODE ? mongoSwaps.slice(0, 1) : mongoSwaps;
            console.log(`Found ${mongoSwaps.length} total swaps`);
            console.log(`${TEST_MODE ? "🧪 TEST MODE: " : ""}Processing ${swapsToMigrate.length} swaps`);
            // Transform MongoDB format to Supabase format
            const supabaseSwaps = swapsToMigrate.map((swap) => ({
                id: swap._id,
                token: swap.token.toLowerCase(),
                chain_id: CHAIN_ID,
                timestamp: swap.timestamp,
                blockNumber: swap.blockNumber,
                index: swap.index,
                sender: swap.sender.toLowerCase(),
                type: swap.type,
                price: swap.price,
                priceUSD: swap.priceUSD,
                amountNativeSwapped: swap.amountNativeSwapped,
                amountTokenSwapped: swap.amountTokenSwapped,
                amountUSDSwapped: swap.amountUSDSwapped,
            }));
            // 🧪 In test mode, log the first record for inspection
            if (TEST_MODE && supabaseSwaps.length > 0) {
                console.log("📋 Sample swap record:", JSON.stringify(supabaseSwaps[0], null, 2));
            }
            // Insert in batches
            for (let i = 0; i < supabaseSwaps.length; i += BATCH_SIZE) {
                const batch = supabaseSwaps.slice(i, i + BATCH_SIZE);
                const { error } = yield supabase.from("swaps").insert(batch);
                if (error) {
                    console.error(`❌ Error inserting swaps batch ${Math.floor(i / BATCH_SIZE) + 1}:`, error);
                    throw error;
                }
                const progress = Math.floor(((i + batch.length) / supabaseSwaps.length) * 100);
                console.log(`✅ Swaps batch ${Math.floor(i / BATCH_SIZE) + 1}/${Math.ceil(supabaseSwaps.length / BATCH_SIZE)} complete (${progress}%)`);
                // Small delay to avoid rate limits
                yield new Promise((resolve) => setTimeout(resolve, 100));
            }
            console.log("🎉 Swaps migration complete!");
        }
        catch (error) {
            console.error("💥 Swaps migration failed:", error);
            throw error;
        }
    });
}
function runMigration() {
    return __awaiter(this, void 0, void 0, function* () {
        console.log(`🚀 Starting MongoDB → Supabase migration ${TEST_MODE ? "(TEST MODE - 1 record each)" : "(FULL MODE)"}...`);
        try {
            yield migrateCandles();
            yield migrateSwaps();
            console.log("🎉 All migrations complete!");
        }
        catch (error) {
            console.error("💥 Migration failed:", error);
            process.exit(1);
        }
    });
}
// Run the migration
runMigration();
