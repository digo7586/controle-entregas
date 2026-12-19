/**
 * Data de corte da EXIBIÇÃO (pedido do Diegoo em 2026-12-18):
 * registros anteriores a esta data ficam ocultos em todas as telas e
 * fora dos totais exibidos. Nada é apagado do banco — o backup/exportação
 * continua completo. Para mostrar tudo de novo, basta voltar a data
 * para bem antes do primeiro registro (ex.: '2000-01-01').
 */
export const DATA_CORTE_EXIBICAO = '2026-12-01';

export const visivelNaExibicao = (date: string): boolean => date >= DATA_CORTE_EXIBICAO;
