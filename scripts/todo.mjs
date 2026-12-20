// Placeholder for npm scripts whose task has not been built yet.
// Exits non-zero so nobody mistakes it for a working command.
const [, , command, task] = process.argv;
console.error(
  `npm run ${command} is not implemented yet. It is built in ${task} (docs/06-BUILD-PLAN.md).`,
);
process.exit(1);
