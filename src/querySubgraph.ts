import axios from "axios";

const BATCH_SIZE = 999; // Define batch size

export async function querySubgraph(
  subgraphUrl: string,
  lastCandleBlock: number,
  lastSwapBlock: number,
  lastSwapIndex: number
) {
  let allCandles: any[] = [];
  let allSwaps: any[] = [];
  let skip = 0;
  let hasMoreData = true;

  while (hasMoreData) {
    const query = `
      query GetCandlestickData($lastCandleBlock: Int, $lastSwapBlock: Int, $lastSwapIndex: Int, $first: Int, $skip: Int) {
        tokens(first: $first, skip: $skip) {
          id
          name
          candles(
            where: {lastBlock_gt: $lastCandleBlock}
            orderBy: lastBlock
            orderDirection: asc
            first: $first
            skip: $skip
          ) {
            token {
              id
            }
            id
            period
            time
            open
            close
            high
            low
            openUSD
            closeUSD
            highUSD
            lowUSD
            tokenTotalAmount
            nativeTotalAmount
            usdTotalAmount
            lastBlock
          }
          swaps(
            where: {or: [{blockNumber_gt: $lastSwapBlock}, {blockNumber: $lastSwapBlock, index_gt: $lastSwapIndex}]}
            orderBy: blockNumber
            orderDirection: asc
            first: $first
            skip: $skip
          ) {
            token {
              id
            }
            id
            sender
            price
            priceUSD
            amountTokenSwapped
            amountNativeSwapped
            amountUSDSwapped
            type
            timestamp
            blockNumber
            index
          }
        }
      }
    `;

    try {
      const response = await axios.post(subgraphUrl, {
        query,
        variables: {
          lastCandleBlock,
          lastSwapBlock,
          lastSwapIndex,
          first: BATCH_SIZE,
          skip,
        },
      });
      const data = response.data.data;

      if (data && data.tokens.length > 0) {
        const candles = data.tokens.flatMap((token: any) => token.candles);
        const swaps = data.tokens.flatMap((token: any) => token.swaps);

        allCandles = allCandles.concat(candles);
        allSwaps = allSwaps.concat(swaps);

        if (candles.length < BATCH_SIZE && swaps.length < BATCH_SIZE) {
          hasMoreData = false; // Exit loop if less than batch size is returned
        } else {
          skip += BATCH_SIZE; // Increment skip for next batch
        }
      } else {
        hasMoreData = false; // Exit loop if no data is returned
      }
    } catch (error) {
      console.error("Error querying subgraph:", error);
      return null;
    }
  }

  return { candles: allCandles, swaps: allSwaps };
}
