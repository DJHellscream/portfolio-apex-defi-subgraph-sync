import { createClient, SupabaseClient } from "@supabase/supabase-js";
import { config } from "dotenv";
import { querySubgraph } from "./querySubgraph";
import { readLastProcessed, writeLastProcessed } from "./trackLastProcessed";
import { existsSync } from "fs";

// Environment setup (unchanged)
console.log("Loading environment variables...");
console.log("DEPLOY_ENV:", process.env.DEPLOY_ENV);
const chainName = process.env.DEPLOY_ENV || "dev";
const envFilePath = `.env.${chainName}`;

if (existsSync(envFilePath)) {
  config({ path: envFilePath });
  console.log(`Loaded environment variables from ${envFilePath}`);
} else {
  console.error(`Environment file ${envFilePath} does not exist.`);
  process.exit(1);
}

const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const SUBGRAPH_URL = process.env.SUBGRAPH_URL;
const INTERVAL: number = parseInt(process.env.INTERVAL || "10000");
const CHAIN_ID = process.env.CHAIN_ID;

if (!SUPABASE_URL || !SUPABASE_SERVICE_KEY || !SUBGRAPH_URL || !CHAIN_ID) {
  console.error("Missing required environment variables.");
  process.exit(1);
}

console.info("==== Supabase URL:", SUPABASE_URL);
console.info("==== Chain ID:", CHAIN_ID);
console.info("==== Subgraph URL:", SUBGRAPH_URL);
console.info("==== Polling Interval:", INTERVAL);

const supabase: SupabaseClient = createClient(
  SUPABASE_URL,
  SUPABASE_SERVICE_KEY,
  {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
    db: {
      schema: "public",
    },
  }
);

let isRunning = false;

const updateDailyAnalytics = async (): Promise<void> => {
  const nowUTC = new Date();
  const todayUTC = new Date(
    Date.UTC(nowUTC.getUTCFullYear(), nowUTC.getUTCMonth(), nowUTC.getUTCDate())
  );
  const todayStr = todayUTC.toISOString().split("T")[0];

  const startOfDayUTC = new Date(todayStr + "T00:00:00.000Z");
  const endOfDayUTC = new Date(todayStr + "T23:59:59.999Z");
  const startTimestamp = Math.floor(startOfDayUTC.getTime() / 1000);
  const endTimestamp = Math.floor(endOfDayUTC.getTime() / 1000);

  let daySwaps: any[] = [];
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

    if (lastId) query.gt("id", lastId);

    const { data: swapBatch, error } = await query;
    if (error) throw error;

    if (!swapBatch || swapBatch.length === 0) {
      hasMore = false;
    } else {
      daySwaps = [...daySwaps, ...swapBatch];
      lastId = swapBatch[swapBatch.length - 1].id;
      if (swapBatch.length < 5000) hasMore = false;
    }
  }

  const dayVolume = daySwaps.reduce(
    (acc, swap) => acc + parseFloat(swap.amountUSDSwapped) / 1e18,
    0
  );
  const dayTransactions = daySwaps.length;

  await supabase.from("daily_analytics").upsert(
    {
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
    },
    { onConflict: "date,chain_id" }
  );

  console.log(
    `📊 Daily analytics updated: $${dayVolume.toFixed(
      2
    )}, ${dayTransactions} txns`
  );
};

// ✅ CORE SYNC FUNCTIONS (unchanged)

const upsertCandlesData = async (candles: any[]): Promise<void> => {
  if (candles.length === 0) return;

  console.time("Upserting candle data into Supabase");

  const candlesData = candles.map((candle: any) => ({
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
    const { error } = await supabase.from("candles").upsert(batch, {
      onConflict: "id",
      ignoreDuplicates: false,
    });
    if (error) {
      console.error("Error upserting candles batch:", error);
      throw error;
    }
  }

  const tokens = new Set(candlesData.map((candle: any) => candle.token));
  const tokensString = Array.from(tokens).join(", ");
  console.log("Upserted candles for tokens:", tokensString);
  console.timeEnd("Upserting candle data into Supabase");
};

const upsertSwapsData = async (swaps: any[]): Promise<string[]> => {
  if (swaps.length === 0) return [];

  console.time("Upserting swap data into Supabase");

  const swapsData = swaps.map((swap: any) => ({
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
    const { error } = await supabase.from("swaps").upsert(batch, {
      onConflict: "id",
      ignoreDuplicates: false,
    });
    if (error) {
      console.error("Error upserting swaps batch:", error);
      throw error;
    }
  }

  const tokens = new Set(swapsData.map((swap: any) => swap.token));
  const tokensString = Array.from(tokens).join(", ");
  console.log("Upserted swaps for tokens:", tokensString);
  console.timeEnd("Upserting swap data into Supabase");

  return Array.from(tokens);
};

const insertDataIntoSupabase = async (
  candles: any[],
  swaps: any[]
): Promise<void> => {
  // 1. Process core data
  await upsertCandlesData(candles);
  await upsertSwapsData(swaps);

  // 2. Update daily analytics only
  if (swaps.length > 0) {
    try {
      console.log("📊 Updating daily analytics...");
      await updateDailyAnalytics(); // Keep this for charts
      console.log("✅ Daily analytics updated successfully");
    } catch (error) {
      console.warn(
        "⚠️ Daily analytics update failed:",
        error instanceof Error ? error.message : "Unknown error"
      );
    }
  }
};

// Rest of the script (signal handlers, main function, etc.) unchanged...
async function cleanup() {
  try {
    console.log("Cleanup complete");
  } catch (error) {
    console.error("Failed during cleanup:", error);
  } finally {
    console.log("Shutdown process complete, exiting now");
    process.exit(0);
  }
}

process.on("SIGINT", async () => {
  console.log("Received SIGINT, shutting down gracefully");
  await cleanup();
});

process.on("SIGTERM", async () => {
  console.log("Received SIGTERM, shutting down gracefully");
  await cleanup();
});

process.on("uncaughtException", async (error) => {
  console.error("Uncaught Exception:", error);
  await cleanup();
});

process.on("unhandledRejection", async (reason, promise) => {
  console.error("Unhandled Rejection at:", promise, "reason:", reason);
  await cleanup();
});

const main = async (): Promise<void> => {
  console.log(`🔄 [${new Date().toISOString()}] Starting sync cycle...`);

  if (isRunning) {
    console.log("Previous execution still running, skipping this interval.");
    return;
  }

  isRunning = true;
  let previous = readLastProcessed(chainName);
  const lastCandleBlock = previous.lastCandleBlock ?? 0;
  const lastSwapBlock = previous.lastSwapBlock ?? 0;
  const lastSwapIndex = previous.lastSwapIndex ?? 0;

  console.log(
    `📊 Last processed: CandleBlock=${lastCandleBlock}, SwapBlock=${lastSwapBlock}, SwapIndex=${lastSwapIndex}`
  );

  try {
    console.log("🔍 Querying subgraph for new data...");
    const subgraphData = await querySubgraph(
      SUBGRAPH_URL,
      lastCandleBlock,
      lastSwapBlock,
      lastSwapIndex
    );

    if (!subgraphData) {
      console.log("❌ No new data fetched from the subgraph.");
      return;
    }

    console.log(
      `✅ Found ${subgraphData.candles.length} candles and ${subgraphData.swaps.length} swaps`
    );

    await insertDataIntoSupabase(subgraphData.candles, subgraphData.swaps);

    const data = subgraphData;
    if ((data && data.candles.length > 0) || data.swaps.length > 0) {
      const maxCandleBlock =
        data.candles.length > 0
          ? Math.max(...data.candles.map((candle: any) => candle.lastBlock))
          : lastCandleBlock;

      const maxSwapBlock =
        data.swaps.length > 0
          ? Math.max(...data.swaps.map((swap: any) => swap.blockNumber))
          : lastSwapBlock;

      const maxSwapIndex =
        data.swaps.length > 0
          ? Math.max(
              ...data.swaps.map((swap: any) =>
                swap.blockNumber === maxSwapBlock ? swap.index : -1
              )
            )
          : lastSwapIndex;

      console.log(
        `💾 Updating last processed: CandleBlock=${maxCandleBlock}, SwapBlock=${maxSwapBlock}, SwapIndex=${maxSwapIndex}`
      );

      writeLastProcessed(chainName, {
        lastCandleBlock:
          maxCandleBlock === -Infinity ? lastCandleBlock : maxCandleBlock,
        lastSwapBlock:
          maxSwapBlock === -Infinity ? lastSwapBlock : maxSwapBlock,
        lastSwapIndex:
          maxSwapIndex === -Infinity ? lastSwapIndex : maxSwapIndex,
      });

      console.log("✅ Successfully updated last processed data.");
    }

    console.log(
      `✅ [${new Date().toISOString()}] Sync cycle completed successfully`
    );
  } catch (error) {
    console.error(
      `❌ [${new Date().toISOString()}] An error occurred during upsertion:`,
      error
    );
  } finally {
    isRunning = false;
    console.log(
      `⏰ [${new Date().toISOString()}] Next sync in ${INTERVAL / 1000} seconds`
    );
  }
};

console.log("🚀 Starting Supabase upserter with incremental analytics...");
console.log(`⏱️  Will sync every ${INTERVAL}ms (${INTERVAL / 1000} seconds)`);

main().then(() => {
  console.log("🔄 Setting up interval timer...");
  setInterval(() => {
    console.log(`\n⏰ [${new Date().toISOString()}] Interval triggered`);
    main();
  }, INTERVAL as number);
});

export { chainName };
