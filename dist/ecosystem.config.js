module.exports = {
    apps: [
      {
        name: "apex-subgraph-mongo-sync-avax",
        script: "index.js",
        env: {
          NODE_ENV: "production",
          DEPLOY_ENV: "avax",
        }
      },
      {
        name: "apex-subgraph-mongo-sync-base",
        script: "index.js",
        env: {
          NODE_ENV: "production",
          DEPLOY_ENV: "base",
        }
      },
      {
        name: "apex-subgraph-mongo-sync-eth",
        script: "index.js",
        env: {
          NODE_ENV: "production",
          DEPLOY_ENV: "eth",
        }
      }
    ]
  };
  