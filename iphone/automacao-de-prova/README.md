# iPhone de prova por USB

Ferramenta do Mac de prova, independente do Nova. Rode todos os comandos sob o mesmo lock usado pelos demais agentes. No Mac compartilhado, use `/tmp/fm-mac.lock`; não escolha outro lock se alguém usar o mesmo aparelho.

```sh
cd "$HOME/.local/share/iphone-auto"
lockf -t 600 "${IPHONE_AUTO_LOCK:-/tmp/fm-mac.lock}" /bin/bash -c '
  set -e
  ./iphone.sh abrir com.apple.camera
  sleep 1
  ./iphone.sh shot camera.png
'
```

- `shot <arquivo.png>` grava no Mac. `abrir com.apple.springboard` pressiona Início para acordar a tela ou voltar à tela inicial; não desbloqueia um aparelho que exija código.
- `tap <x> <y>` e `swipe <x1> <y1> <x2> <y2> [ms]` usam pixels da captura, a partir do canto superior esquerdo. O `swipe` dura 350 ms por padrão. A prova foi feita em retrato.
- O `tap` tem a duração e o deslocamento de uma mão: o dedo desce no ponto, desliza de 0,5% a 2% do lado menor do quadro do VNC (de 6 a 25 px no quadro de 1242×2208, de 2 a 8 no de 414×736) e sobe onde parou, em 60 a 140 ms. Dois toques seguidos nunca repetem a duração nem o deslocamento.
- `camera <x_foco> <y_foco> <x_disparo> <y_disparo>` pressiona Início duas vezes, como o `abrir`, abre a Câmera (`com.apple.camera`), espera de 2,0 a 4,5 s, toca o foco, espera de 0,6 a 1,9 s e toca o disparo, tudo numa conexão só. Os valores são sorteados por faixa, com um jeito (mais lento ou mais rápido) que muda a cada chamada, e duas sequências seguidas nunca repetem o intervalo: o último valor de cada coisa fica em `ritmo.json`. O toque que o usuário faz pelo console do iPhone no Nova não passa por aqui e segue sem atraso.
- `camera <x_foco> <y_foco> <x_disparo> <y_disparo> <bundle ou endereço> [<x> <y>]...` faz a mesma sequência em outro app: abre o bundle (`uiopen --bundleid`) ou o endereço `http://` ou `https://` no Safari (`uiopen <endereço>`) e, antes do foco, toca cada botão do caminho até a câmera do app (o "+" do TikTok, o ícone da câmera do WhatsApp), esperando de 4,6 a 7,0 s antes de cada um, o tempo de o app abrir e a mão achar o botão. A espera de um botão nunca repete a do botão anterior nem a do mesmo botão na sequência anterior (`ate_o_botao_1`, `ate_o_botao_2`... no `ritmo.json`). Sem caminho, a espera de 2,0 a 4,5 s vem logo depois de abrir, como na Câmera. O app ou o endereço e os botões são conferidos antes de abrir qualquer coisa.
- `abrir <bundle>` pressiona Início duas vezes, com 1 s entre elas, e só então usa `uiopen`: a tela apagada acorda, a tela bloqueada sem código vai para a tela inicial e o app que já estava aberto vai para o fundo e volta. Com a tela apagada ou bloqueada, o `uiopen` abre o app sem câmera ativa, e a ponte não recebe nenhum quadro. Faça uma captura em seguida para confirmar que o app apareceu.
- `log <segundos>` transmite o log do iPhone para a saída padrão por até o tempo solicitado (1 a 999 segundos).

## Instalação

1. No Mac, copie `iphone.sh`, `toque.py`, `humanizacao.py` e este README para `~/.local/share/iphone-auto/`. Nessa pasta, rode `python3 -m venv venv` e `venv/bin/pip install pymobiledevice3==11.66.1`. A [captura DVT](https://github.com/doronz88/pymobiledevice3) depende do pareamento USB e da imagem de desenvolvedor montada.
2. Use um encaminhamento SSH por USB já configurado. O iPhone de prova precisa ter jailbreak rootless, `uiopen` e `timeout`. Confira o host do iPhone no `known_hosts` antes de usar o script; ele não aceita uma chave de host nova automaticamente.
3. Para toque, guarde `dpkg -l` antes de copiar o executável. Baixe o [TrollVNC 3.2-272 rootless](https://github.com/owngoal-dev/TrollVNC/releases/tag/v3.2-272), arquivo `com.82flex.trollvnc_3.2-272_iphoneos-arm64.deb`. Confira o SHA-256 `eff873a15d6b5a2afb287111f04a8a89532cb4bf7acbf63b5e3160c8a27753df`, igual ao do índice do Havoc. Em uma máquina com `dpkg-deb`, use `dpkg-deb -x <arquivo.deb> <pasta-temporaria>`. Copie **somente** `var/jb/usr/bin/trollvncserver` da pasta extraída para `/var/mobile/.iphone-auto/trollvncserver` no iPhone, como `mobile`, com permissão `700`. Faça a cópia sob o lock do Mac. Não instale o pacote inteiro: ele carrega um serviço persistente. O script roda o binário sob demanda, com conexão reversa por SSH restrita ao loopback, sem publicar o VNC na rede.

## Configuração

| Variável | Padrão |
| --- | --- |
| `IPHONE_AUTO_LOCK` | `/tmp/fm-mac.lock` no exemplo acima; o lock é aplicado pelo chamador. |
| `IPHONE_AUTO_VENV` | `venv` ao lado de `iphone.sh`. |
| `IPHONE_SSH_HOST`, `IPHONE_SSH_PORT`, `IPHONE_SSH_USER` | `localhost`, `2222`, `mobile`. |
| `IPHONE_SSH_IDENTITY`, `IPHONE_SSH_KNOWN_HOSTS` | Se não definidas, são usadas a identidade e a lista de hosts configuradas no OpenSSH. Informe só caminhos locais; não passe o conteúdo da chave. |
| `PYMOBILEDEVICE3_UDID` | O primeiro aparelho USB; defina localmente se houver mais de um. O SSH deve apontar para o mesmo aparelho. |
| `IPHONE_SHOT_LARGURA`, `IPHONE_SHOT_ALTURA` | `1242`, `2208` em retrato. Ajuste para as dimensões do PNG de outro aparelho. |
| `IPHONE_AUTO_RITMO` | `~/.local/share/iphone-auto/ritmo.json`, onde ficam os últimos valores sorteados para o próximo toque não repeti-los. |
| `IPHONE_TROLLVNC_BIN`, `IPHONE_VNC_PORT` | `/var/mobile/.iphone-auto/trollvncserver`, `41247` no loopback do iPhone. |

Para remover, sob o mesmo lock: apague o executável copiado no iPhone e a pasta vazia que o abrigava; no Mac, remova os quatro arquivos da ferramenta e o `ritmo.json`. Apague o venv apenas se nenhum outro programa, inclusive o Nova, estiver usando esse caminho. Não há pacote, serviço persistente nem configuração do Nova a restaurar.
