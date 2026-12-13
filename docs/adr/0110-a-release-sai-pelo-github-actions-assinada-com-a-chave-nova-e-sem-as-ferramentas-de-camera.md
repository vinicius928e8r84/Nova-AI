# A release sai pelo GitHub Actions, assinada com a chave nova e sem as ferramentas de câmera

O release do PC (`docs/release-diario.md`) deixa de ser o caminho: o PC ficou comprometido, a chave que assinava lá não serve mais, e o release levava a câmera falsa, o CAM LIVE e o resto das ferramentas de câmera, som e GPS que a [0107](0107-a-camera-o-som-e-o-gps-do-iphone-sao-injetados-de-proposito.md) deixa no produto. A 0107 continua valendo para o app que o dono usa; o que muda é o que uma release automática leva.

**Quem assina e onde.** O fluxo `.github/workflows/release.yml` roda a cada merge na `main` que muda `app/`. Só o trabalho `publicar` lê a chave, e ele roda no Environment `release`, que só aceita a `main`. A chave privada é gerada pelo dono, na máquina dele, e colada como secret do Environment; nenhum agente a toca. Antes de assinar, o fluxo confere que a privada é a par da chave pública que está no app e que a pública não é uma das de `scripts/release/chaves-recusadas.json` (a antiga está lá).

**O que a release não leva.** `scripts/release/ferramentas-de-camera.json` lista o que fica de fora; em dúvida o arquivo entra na lista. A montagem copia `app/` para uma pasta de trabalho e só apaga: o código das ferramentas não é editado. Onde um arquivo que fica ainda dá `require` num módulo apagado, entra um módulo inerte no mesmo caminho. O `main-de-release.js` recusa registrar canal IPC dessas ferramentas e a `guarda-de-release.js` tira as entradas delas da tela, porque as telas moram no bundle minificado, que não se edita.

**A barreira.** `scripts/release/conferir-pacote.js` roda no fluxo antes de qualquer build e de novo sobre o instalador montado; o teste `pacote-sem-camera.test.js` prova, com pacote sabotado, que arquivo novo de câmera, módulo de verdade no lugar do inerte, apk, tag do CAM LIVE, canal registrado ou entrada na tela fazem a release parar.

**Windows confere a assinatura.** `atualizador-windows.js` herda do `NsisUpdater`, mantém a conferência de publicador do `electron-updater` e acrescenta a assinatura Ed25519 do `.exe`, a mesma do Mac, com o `<instalador>.exe.sig` ao lado.

**O que fica de fora.** Os apps instalados hoje têm a chave pública antiga: no Mac eles recusam o que a chave nova assina, então cada Mac instala uma vez à mão a primeira versão nova. As telas das ferramentas continuam no bundle, só inacessíveis.
