// Ids FALSOS, so para os testes: reproduzem o pre-preenchimento que a app NAO traz (instalacao nova = sem contas).
import { SqliteRepo } from '../src/main/db/sqlite'

SqliteRepo.preenchidoMeta = {
  'Espaço Exemplo': { business: '1100000000000001', conta: 'act\u005f2200000000000001' },
  'Espaço Segundo': { business: '1100000000000002', conta: 'act\u005f2200000000000002' },
  'Espaço Pessoal': { business: '1100000000000003', conta: null },
}
