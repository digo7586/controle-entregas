import { createApp } from './app.js';
import { ensureSchema, dbConfigured } from './db.js';

const PORT = Number(process.env.PORT || 3000);

const app = createApp();

app.listen(PORT, () => {
  console.log(`[server] Controle de Entregas ouvindo na porta ${PORT}`);
  console.log(`[server] banco ${dbConfigured ? 'configurado' : 'NÃO configurado (defina DB_HOST/DB_USER/DB_NAME)'}`);
  // Aplica o schema sem bloquear a subida (banco pode estar dormindo);
  // se falhar, ensureSchema tenta de novo no primeiro uso da API.
  void ensureSchema();
});
