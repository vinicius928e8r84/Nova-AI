# iPhone de prova por USB

O script roda no `fm-mac`. Use sempre `lockf -t 600 /tmp/fm-mac.lock`, inclusive para uma sequência inteira de captura, toque e conferência. Nada precisa rodar dentro do Nova.

```sh
ssh fm-mac 'lockf -t 600 /tmp/fm-mac.lock /bin/bash -s' <<'MAC'
set -e
cd "$HOME/.local/share/iphone-auto"
./iphone.sh abrir com.apple.springboard
sleep .5
./iphone.sh abrir com.apple.springboard
sleep .5
./iphone.sh shot inicio.png
./iphone.sh abrir com.apple.camera
sleep 1
./iphone.sh shot camera.png
MAC
```

- `shot <arquivo.png>` grava no Mac. Se a tela estiver apagada, `abrir com.apple.springboard` pressiona Início; outra pressão abre a tela inicial no aparelho de prova. O comando não desbloqueia um aparelho que exija código.
- `tap <x> <y>` e `swipe <x1> <y1> <x2> <y2> [ms]` usam pixels da captura, a partir do canto superior esquerdo. A prova foi feita em retrato (1242 × 2208). O gesto dura 350 ms por padrão.
- `abrir <bundle>` usa `uiopen`; faça captura em seguida para confirmar que o app apareceu.
- `log <segundos>` transmite o log do iPhone para a saída padrão por até o tempo solicitado (1 a 999 segundos).

## Reaplicar ou remover

No Mac, os arquivos `iphone.sh`, `toque.py` e este README ficam em `~/.local/share/iphone-auto/`, junto do venv criado com `python3 -m venv venv` e `venv/bin/pip install pymobiledevice3==11.66.1`. A [captura DVT](https://github.com/doronz88/pymobiledevice3) depende do pareamento USB e da imagem de desenvolvedor montada. A conexão SSH usa a chave e o `known_hosts_iphone` já existentes no Mac.

Para toque, o [TrollVNC 3.2-272 rootless](https://github.com/owngoal-dev/TrollVNC/releases/tag/v3.2-272) vem do pacote `com.82flex.trollvnc_3.2-272_iphoneos-arm64.deb`. A soma SHA-256 do arquivo oficial coincide com a do índice do Havoc: `eff873a15d6b5a2afb287111f04a8a89532cb4bf7acbf63b5e3160c8a27753df`. Extraia somente `var/jb/usr/bin/trollvncserver` e copie como `mobile` para `/var/mobile/.iphone-auto/trollvncserver` no iPhone, com permissão `700`. **Não instale o pacote inteiro:** o instalador carrega um serviço persistente. O script executa o binário só durante cada comando, em conexão reversa por SSH, sem anunciar na rede nem abrir servidor VNC no iPhone. A captura e o log não dependem desse binário.

Para desfazer, sob o mesmo lock: remova esse executável no iPhone e a pasta vazia `/var/mobile/.iphone-auto`; remova `~/.local/share/iphone-auto/` no Mac depois de guardar as provas e `pacotes-antes.txt`, se necessário. Não há pacote, serviço persistente nem configuração do Nova a restaurar.
