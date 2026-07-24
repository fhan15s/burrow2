module.exports = {
  apps: [
    {
      name: "burrow",
      script: "server.cjs",
      // Not nodemon: pm2's own restart-on-crash replaces what nodemon's
      // file-watching was for in dev. `npm run dev` keeps using nodemon separately.
      watch: false,
      env: {
        NODE_ENV: "production",
      },
      out_file: "./logs/out.log",
      error_file: "./logs/error.log",
    },
    {
      // Same "npm run dev" (vite + nodemon on 5173/3001) but supervised by
      // pm2 so it survives crashes and doesn't die with whatever tool/shell
      // session started it. Don't run alongside "burrow" — both bind :3001.
      name: "burrow-dev",
      script: "npm",
      args: "run dev",
      watch: false,
      out_file: "./logs/dev-out.log",
      error_file: "./logs/dev-error.log",
    },
  ],
};
