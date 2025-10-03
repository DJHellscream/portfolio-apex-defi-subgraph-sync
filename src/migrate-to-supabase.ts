// migrate-to-supabase.ts
import { createClient } from "@supabase/supabase-js";
import * as fs from "fs";

const supabaseUrl = process.env.SUPABASE_URL;
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl || !supabaseServiceKey) {
  console.error("❌ Missing Supabase environment variables");
  process.exit(1);
}

const supabase = createClient(supabaseUrl, supabaseServiceKey);

const BATCH_SIZE = 1000; // Insert 1000 records at a time
const CHAIN_ID = 43114; // Avalanche
const TEST_MODE = true; // 🧪 Enable test mode for single record testing

interface MongoCandle {
  _id: string;
  token: string;
  time: number;
  period: number;
  open: string;
  high: string;
  low: string;
  close: string;
  openUSD: string;
  highUSD: string;
  lowUSD: string;
  closeUSD: string;
  nativeVolume: string;
  tokenVolume: string;
  usdVolume: string;
  lastBlock: number;
}

interface SupabaseCandle {
  id: string;
  token: string;
  chain_id: number;
  time: number;
  period: number;
  open: string;
  high: string;
  low: string;
  close: string;
  openUSD: string;
  highUSD: string;
  lowUSD: string;
  closeUSD: string;
  nativeVolume: string;
  tokenVolume: string;
  usdVolume: string;
  lastBlock: number;
}

interface MongoSwap {
  _id: string;
  token: string;
  timestamp: number;
  blockNumber: number;
  index: number;
  sender: string;
  type: string;
  price: string;
  priceUSD: string;
  amountNativeSwapped: string;
  amountTokenSwapped: string;
  amountUSDSwapped: string;
}

interface SupabaseSwap {
  id: string;
  token: string;
  chain_id: number;
  timestamp: number;
  blockNumber: number;
  index: number;
  sender: string;
  type: string;
  price: string;
  priceUSD: string;
  amountNativeSwapped: string;
  amountTokenSwapped: string;
  amountUSDSwapped: string;
}

async function migrateCandles(): Promise<void> {
  console.log("🕯️ Starting candles migration...");

  try {
    const rawData = fs.readFileSync("./apex-candles-avax.Candles.json", "utf8");
    const mongoCandles: MongoCandle[] = JSON.parse(rawData);

    // 🧪 Test mode: only take the first record
    const candlesToMigrate = TEST_MODE
      ? mongoCandles.slice(0, 1)
      : mongoCandles;

    console.log(`Found ${mongoCandles.length} total candles`);
    console.log(
      `${TEST_MODE ? "🧪 TEST MODE: " : ""}Processing ${
        candlesToMigrate.length
      } candles`
    );

    // Transform MongoDB format to Supabase format
    const supabaseCandles: SupabaseCandle[] = candlesToMigrate.map(
      (candle) => ({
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
      })
    );

    // 🧪 In test mode, log the first record for inspection
    if (TEST_MODE && supabaseCandles.length > 0) {
      console.log(
        "📋 Sample candle record:",
        JSON.stringify(supabaseCandles[0], null, 2)
      );
    }

    // Insert in batches
    for (let i = 0; i < supabaseCandles.length; i += BATCH_SIZE) {
      const batch = supabaseCandles.slice(i, i + BATCH_SIZE);

      const { error } = await supabase.from("candles").insert(batch);

      if (error) {
        console.error(
          `❌ Error inserting candles batch ${Math.floor(i / BATCH_SIZE) + 1}:`,
          error
        );
        throw error;
      }

      const progress = Math.floor(
        ((i + batch.length) / supabaseCandles.length) * 100
      );
      console.log(
        `✅ Candles batch ${Math.floor(i / BATCH_SIZE) + 1}/${Math.ceil(
          supabaseCandles.length / BATCH_SIZE
        )} complete (${progress}%)`
      );

      // Small delay to avoid rate limits
      await new Promise((resolve) => setTimeout(resolve, 100));
    }

    console.log("🎉 Candles migration complete!");
  } catch (error) {
    console.error("💥 Candles migration failed:", error);
    throw error;
  }
}

async function migrateSwaps(): Promise<void> {
  console.log("💱 Starting swaps migration...");

  try {
    const rawData = fs.readFileSync("./apex-candles-avax.Swaps.json", "utf8");
    const mongoSwaps: MongoSwap[] = JSON.parse(rawData);

    // 🧪 Test mode: only take the first record
    const swapsToMigrate = TEST_MODE ? mongoSwaps.slice(0, 1) : mongoSwaps;

    console.log(`Found ${mongoSwaps.length} total swaps`);
    console.log(
      `${TEST_MODE ? "🧪 TEST MODE: " : ""}Processing ${
        swapsToMigrate.length
      } swaps`
    );

    // Transform MongoDB format to Supabase format
    const supabaseSwaps: SupabaseSwap[] = swapsToMigrate.map((swap) => ({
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
      console.log(
        "📋 Sample swap record:",
        JSON.stringify(supabaseSwaps[0], null, 2)
      );
    }

    // Insert in batches
    for (let i = 0; i < supabaseSwaps.length; i += BATCH_SIZE) {
      const batch = supabaseSwaps.slice(i, i + BATCH_SIZE);

      const { error } = await supabase.from("swaps").insert(batch);

      if (error) {
        console.error(
          `❌ Error inserting swaps batch ${Math.floor(i / BATCH_SIZE) + 1}:`,
          error
        );
        throw error;
      }

      const progress = Math.floor(
        ((i + batch.length) / supabaseSwaps.length) * 100
      );
      console.log(
        `✅ Swaps batch ${Math.floor(i / BATCH_SIZE) + 1}/${Math.ceil(
          supabaseSwaps.length / BATCH_SIZE
        )} complete (${progress}%)`
      );

      // Small delay to avoid rate limits
      await new Promise((resolve) => setTimeout(resolve, 100));
    }

    console.log("🎉 Swaps migration complete!");
  } catch (error) {
    console.error("💥 Swaps migration failed:", error);
    throw error;
  }
}

async function runMigration(): Promise<void> {
  console.log(
    `🚀 Starting MongoDB → Supabase migration ${
      TEST_MODE ? "(TEST MODE - 1 record each)" : "(FULL MODE)"
    }...`
  );

  try {
    await migrateCandles();
    await migrateSwaps();
    console.log("🎉 All migrations complete!");
  } catch (error) {
    console.error("💥 Migration failed:", error);
    process.exit(1);
  }
}

// Run the migration
runMigration();
