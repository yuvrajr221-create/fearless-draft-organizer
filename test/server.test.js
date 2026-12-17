const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');

for (const [name, port, expected] of [['default', '', '3000'], ['configured', '4567', '4567']]) {
  test(`server binds all interfaces on the ${name} port`, () => {
    const script = `
      const app = require('./src/app');
      require('./src/champions').load = () => Promise.resolve();
      app.listen = (port, host) => console.log(JSON.stringify({ port: String(port), host }));
      require('./src/server');
    `;
    const result = spawnSync(process.execPath, ['-e', script], {
      cwd: require('node:path').join(__dirname, '..'),
      env: { ...process.env, PORT: port },
      encoding: 'utf8',
    });
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(JSON.parse(result.stdout), { port: expected, host: '0.0.0.0' });
  });
}