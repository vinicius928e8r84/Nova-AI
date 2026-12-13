# A release é cortada por âncora e não leva código das ferramentas de câmera

A primeira versão da release automática (0110) apagava os arquivos das ferramentas de câmera, spoof, GPS e CAM LIVE, punha um módulo inerte de mesmo nome no lugar e escondia as telas no bundle com uma guarda. Isso foi recusado: o código das ferramentas não pode estar na release, nem inerte nem escondido.

**Decisão.** A montagem da release corta, e só na release, tudo o que chama essas ferramentas. Arquivos do processo principal (`main.js`, `main.janela.js`, `main.midia.js`, `preload.js`, `main.encerramento.js` e outros) recebem os cortes de `scripts/release/cortes-da-release.json`. O bundle da interface, que não tem fonte, recebe os cortes de `interface/sem-ferramentas-de-camera/cortes_da_release.py`, escritos no mesmo formato e com o mesmo `cortes.py` da [0105](0105-o-nova-nao-tem-mais-baixador-estudio-de-fotos-gravacao-de-tela-nem-sinais.md): cada corte tem uma âncora que aparece uma vez e um tamanho exato. `node-media-server` e `@capacitor/android` saem do `package.json` da release.

**Falha dura.** Se uma âncora não casar, se o tamanho de um corte não bater ou se sobrar `require` para arquivo que saiu, a montagem falha e apaga a pasta: nunca há saída parcial. Quando o bundle mudar, alguém refaz a tabela; a release não sai com uma tabela velha.

**Não é uma etapa do aplicador.** A tabela não entra em `interface/aplicar-patches.py` nem mexe em `app/`: a versão de desenvolvimento segue com as ferramentas como estão (0107). Só a montagem da release chama o corte.

**Prova.** `pacote-sem-camera.test.js` monta o pacote e varre nomes, textos e canais da lista em JSON (inclusive dentro de um `app.asar`), confere que as dependências proibidas não entraram, que o processo principal arranca sem registrar canal dessas ferramentas, que todo canal que o app chama está registrado e que as telas abrem sem as ferramentas e sem erro novo. Com pacote sabotado e com âncora quebrada a barreira acusa.

**O que a release perde, além das ferramentas.** O disfarce de câmera e microfone do navegador da fazenda e a geolocalização do navegador saem também (em dúvida, sai). O resto do disfarce da fazenda (canvas, WebGL, plataforma) fica.
