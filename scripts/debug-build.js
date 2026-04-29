const nextBuild = require('next/dist/build').default;

process.on('uncaughtException', (err) => {
  console.error('Uncaught exception:', err.stack || err);
  process.exit(1);
});

nextBuild(process.cwd(), {})
  .then(() => {
    console.log('Build completed successfully.');
  })
  .catch((err) => {
    console.error('Build failed with error:', err.stack || err);
    process.exit(1);
  });
