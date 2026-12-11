// Teste local do servidor SEM banco real:
// - /api/health responde sem auth
// - rotas protegidas retornam 401 sem sessão (e com cookie adulterado)
// - verificação do token Google rejeita token inválido
// - fallback SPA serve o index.html
// Uso: npm run build && npm run test:server
process.env.JWT_SECRET = 'segredo-de-teste-local';
process.env.GOOGLE_CLIENT_ID = 'client-id-de-teste.apps.googleusercontent.com';
delete process.env.DB_HOST;
delete process.env.DB_USER;
delete process.env.DB_NAME;

const { createApp } = await import('../server/app.js');
const { verifyGoogleCredential } = await import('../server/auth.js');

let failures = 0;
const check = (name, cond) => {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}`);
  if (!cond) failures++;
};

// Unidade: token inválido é rejeitado (verifier simulando falha de assinatura)
try {
  await verifyGoogleCredential('token.lixo.aqui', async () => { throw new Error('bad signature'); });
  check('verifyGoogleCredential rejeita token inválido', false);
} catch (err) {
  check('verifyGoogleCredential rejeita token inválido (401)', err.status === 401);
}
// Unidade: payload válido é normalizado
const g = await verifyGoogleCredential('qualquer', async () => ({
  sub: '123', email: 'Pessoa@Exemplo.com', email_verified: true, name: 'Pessoa', picture: null,
}));
check('verifyGoogleCredential normaliza e-mail', g.email === 'pessoa@exemplo.com' && g.sub === '123');
// Unidade: sem credencial -> 400
try {
  await verifyGoogleCredential('');
  check('verifyGoogleCredential sem credencial', false);
} catch (err) {
  check('verifyGoogleCredential sem credencial (400)', err.status === 400);
}

const server = createApp().listen(0);
const base = `http://127.0.0.1:${server.address().port}`;
try {
  const health = await fetch(`${base}/api/health`);
  const healthBody = await health.json();
  check('GET /api/health 200 sem auth', health.status === 200 && healthBody.ok === true);
  check('health indica banco não configurado', healthBody.db === 'not_configured');

  for (const path of ['/api/auth/me', '/api/records', '/api/fuel-fills', '/api/settings', '/api/payment-marks']) {
    const res = await fetch(`${base}${path}`);
    check(`GET ${path} sem sessão -> 401`, res.status === 401);
  }

  const tampered = await fetch(`${base}/api/records`, {
    headers: { cookie: 'ce_session=eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOjEsImV4cCI6OTk5OTk5OTk5OX0.assinatura-falsa' },
  });
  check('cookie de sessão adulterado -> 401', tampered.status === 401);

  const badLogin = await fetch(`${base}/api/auth/google`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ credential: 'nao-e-um-token' }),
  });
  check('POST /api/auth/google com token inválido -> 401', badLogin.status === 401);

  const spa = await fetch(`${base}/alguma-rota-do-app`);
  const html = await spa.text();
  check('fallback SPA serve index.html', spa.status === 200 && html.includes('Controle de Entregas'));

  const notFound = await fetch(`${base}/api/nao-existe`);
  check('rota /api desconhecida -> 404 JSON', notFound.status === 404);
} finally {
  server.close();
}

console.log(failures ? `\n${failures} falha(s)` : '\nTudo certo.');
process.exit(failures ? 1 : 0);
