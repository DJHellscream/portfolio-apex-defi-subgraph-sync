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
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.querySubgraph = void 0;
const axios_1 = __importDefault(require("axios"));
const BATCH_SIZE = 999; // Define batch size
function querySubgraph(subgraphUrl, lastCandleBlock, lastSwapBlock, lastSwapIndex) {
    return __awaiter(this, void 0, void 0, function* () {
        let allCandles = [];
        let allSwaps = [];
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
                const response = yield axios_1.default.post(subgraphUrl, {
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
                    const candles = data.tokens.flatMap((token) => token.candles);
                    const swaps = data.tokens.flatMap((token) => token.swaps);
                    allCandles = allCandles.concat(candles);
                    allSwaps = allSwaps.concat(swaps);
                    if (candles.length < BATCH_SIZE && swaps.length < BATCH_SIZE) {
                        hasMoreData = false; // Exit loop if less than batch size is returned
                    }
                    else {
                        skip += BATCH_SIZE; // Increment skip for next batch
                    }
                }
                else {
                    hasMoreData = false; // Exit loop if no data is returned
                }
            }
            catch (error) {
                console.error("Error querying subgraph:", error);
                return null;
            }
        }
        return { candles: allCandles, swaps: allSwaps };
    });
}
exports.querySubgraph = querySubgraph;
