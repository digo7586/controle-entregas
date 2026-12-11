import type { DeliveryRepository } from './repository';
import { LocalStorageRepository } from './localStorageRepo';
import { ApiRepository } from './apiRepo';

/**
 * Ponto único de troca da camada de dados.
 *
 * VITE_DATA_MODE=api   → nuvem (API REST + login Google + MySQL no Railway)
 * VITE_DATA_MODE=local → só no aparelho (localStorage), sem login
 * Sem a variável: produção usa api, desenvolvimento usa local.
 */
export const dataMode: 'api' | 'local' =
  import.meta.env.VITE_DATA_MODE === 'api'
    ? 'api'
    : import.meta.env.VITE_DATA_MODE === 'local'
      ? 'local'
      : import.meta.env.PROD
        ? 'api'
        : 'local';

export const repo: DeliveryRepository =
  dataMode === 'api' ? new ApiRepository() : new LocalStorageRepository();
