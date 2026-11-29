#!/bin/sh
set -e
D="$(cd "$(dirname "$0")" && pwd)"
T="$(mktemp -d "${TMPDIR:-/tmp}/novaproxy-caracterizacao.XXXXXX")"
trap 'rm -rf "$T"' EXIT
RELATORIO="$T/relatorio.txt"

executar() {
    if "$@" > "$T/saida.txt" 2>&1; then codigo=0; else codigo=$?; fi
    echo "saiu com $codigo" >> "$RELATORIO"
    tr -d '\r' < "$T/saida.txt" | cat -v >> "$RELATORIO"
}

caracterizar_parser() {
    clang -fobjc-arc -framework Foundation -o "$T/parse_test" \
        "$D/parse_test.m" "$D/parse_palco.m" "$D/../ProxyConfig.m"
    echo "== parser sem quebra" >> "$RELATORIO"
    executar env NOVA_CASOS="$T/casos.txt" "$T/parse_test"
    total=$(wc -l < "$T/casos.txt" | tr -d ' ')
    i=0
    while [ "$i" -lt "$total" ]; do
        echo "== parser caso $i quebrado: $(sed -n "$((i + 1))p" "$T/casos.txt")" >> "$RELATORIO"
        executar env NOVA_CASO_QUEBRADO=$i "$T/parse_test"
        i=$((i + 1))
    done
}

quebrar_upstream() {
    cp "$D/../Upstream.m" "$D/../Upstream.h" "$D/../Socks5.h" "$D/../Conexao.h" "$T/"
    DE="$2" PARA="$3" perl -0pi -e 'die "trecho ausente ou repetido: $ENV{DE}\n" unless (() = /\Q$ENV{DE}\E/g) == 1; s/\Q$ENV{DE}\E/$ENV{PARA}/' "$T/Upstream.m"
    clang -fobjc-arc -w -framework Foundation -o "$T/upstream_test" \
        "$D/upstream_test.m" "$D/conexao_palco.m" "$T/Upstream.m" "$D/../Socks5.m"
    echo "== upstream quebra $1" >> "$RELATORIO"
    executar "$T/upstream_test"
}

caracterizar_upstream() {
    clang -fobjc-arc -framework Foundation -o "$T/upstream_test" \
        "$D/upstream_test.m" "$D/conexao_palco.m" "$D/../Upstream.m" "$D/../Socks5.m"
    echo "== upstream sem quebra" >> "$RELATORIO"
    executar "$T/upstream_test"
    quebrar_upstream http-nao-abre 'if (!strstr(status, " 200")) {' 'if (!strstr(status, " 999")) {'
    quebrar_upstream http-recusa-passa 'if (!strstr(status, " 200")) {' 'if (0) {'
    quebrar_upstream http-recusa-sem-codigo '"proxy HTTP recusou o CONNECT: %s", status' '"proxy HTTP recusou o CONNECT"'
    quebrar_upstream http-connect-errado '@"CONNECT %s:%d HTTP/1.1\r\n"' '@"CONNEKT %s:%d HTTP/1.1\r\n"'
    quebrar_upstream http-auth-errada 'Proxy-Authorization: Basic ' 'Proxy-Authorization: Bearer '
    quebrar_upstream http-tunel-fechado 'copiar_linha_de_status(resp, status, sizeof(status));' 'close(fd); copiar_linha_de_status(resp, status, sizeof(status));'
    quebrar_upstream socks4a-nao-abre 'if (resp[1] != 0x5A)' 'if (resp[1] != 0x5C)'
    quebrar_upstream socks4-cabecalho 'req[n++] = 0x04;' 'req[n++] = 0x05;'
    quebrar_upstream socks4-porta 'req[n++] = (unsigned char)(destino.alvo.porta & 0xFF);' 'req[n++] = (unsigned char)((destino.alvo.porta + 1) & 0xFF);'
    quebrar_upstream socks4a-endereco 'req[n++] = 0; req[n++] = 0; req[n++] = 0; req[n++] = 1;' 'req[n++] = 0; req[n++] = 0; req[n++] = 0; req[n++] = 2;'
    quebrar_upstream socks4-usuario '(destino.usuario && destino.usuario[0]) ? destino.usuario : ""' '"uXr"'
    quebrar_upstream socks4a-host 'n = anexar_texto(req, n, destino.alvo.host);' 'n = anexar_texto(req, n, "alvo.exemplo.cox");'
    quebrar_upstream socks4-recusa-passa 'if (resp[1] != 0x5A) {' 'if (resp[1] != 0x5A && resp[1] != 0x5B) {'
    quebrar_upstream socks4-recusa-sem-texto 'proxy SOCKS4 recusou o destino' 'proxy SOCKS4 negou o destino'
    quebrar_upstream https-aceito 'static int via_https(ProxyMontante proxy, Endereco alvo, Falha falha) {' 'static int via_https(ProxyMontante proxy, Endereco alvo, Falha falha) { return 0;'
    quebrar_upstream https-sem-texto 'esquema https (TLS' 'esquema TLS (TLS'
}

caracterizar_roteiro() {
    nome=$1
    shift
    clang -fobjc-arc -framework Foundation -o "$T/$nome" "$D/$nome.m" "$D/roteiro_palco.m" "$D/conexao_palco.m" \
        "$D/../Upstream.m" "$D/../Socks5.m" "$@"
    echo "== $nome sem quebra" >> "$RELATORIO"
    executar "$T/$nome"
}

montar_config() {
    clang -fobjc-arc -w -framework Foundation -o "$2" "$D/config_test.m" "$D/config_palco.m" "$1/ProxyConfig.m"
}

montar_sysproxy() {
    clang -fobjc-arc -w -framework Foundation -o "$2" "$D/sysproxy_test.m" "$D/sc_palco.m" "$1/SysProxy.m"
}

montar_comandos() {
    clang -fobjc-arc -w -framework Foundation -o "$2" "$1/main.m" "$1/ProxyConfig.m" "$D/comandos_palco.m" "$D/config_palco.m"
}

rodar_config() {
    "$1"
}

rodar_sysproxy() {
    "$1"
}

rodar_comandos() {
    sh "$D/cenas_do_comando.sh" "$1" "$T/raiz-dos-comandos"
}

caracterizar_cenas() {
    teste=$1
    "montar_$teste" "$D/.." "$T/$teste"
    "rodar_$teste" "$T/$teste" > "$T/base_$teste.txt" 2>&1 || true
    echo "== $teste sem quebra" >> "$RELATORIO"
    tr -d '\r' < "$T/base_$teste.txt" | cat -v >> "$RELATORIO"
}

quebrar_fonte() {
    teste=$1
    arquivo=$2
    nome=$3
    rm -rf "$T/fonte"
    mkdir "$T/fonte"
    cp "$D"/../*.m "$D"/../*.h "$T/fonte/"
    DE="$4" PARA="$5" perl -0pi -e 'die "trecho ausente ou repetido: $ENV{DE}\n" unless (() = /\Q$ENV{DE}\E/g) == 1; s/\Q$ENV{DE}\E/$ENV{PARA}/' "$T/fonte/$arquivo"
    "montar_$teste" "$T/fonte" "$T/quebrado"
    "rodar_$teste" "$T/quebrado" > "$T/quebrado.txt" 2>&1 || true
    echo "== $teste quebra $nome" >> "$RELATORIO"
    if diff "$T/base_$teste.txt" "$T/quebrado.txt" > "$T/diferenca.txt"; then
        echo "A QUEBRA $nome NÃO MUDOU NENHUMA CENA" >> "$RELATORIO"
    else
        tr -d '\r' < "$T/diferenca.txt" | cat -v >> "$RELATORIO"
    fi
}

mkdir -p "$T/raiz-dos-comandos"

quebrar_config() {
    quebrar_fonte config ProxyConfig.m "$@"
}

quebrar_sysproxy() {
    quebrar_fonte sysproxy SysProxy.m "$@"
}

quebrar_comandos() {
    quebrar_fonte comandos main.m "$@"
}

caracterizar_config() {
    caracterizar_cenas config
    quebrar_config esquema-socks4a-some '@"socks4", @"socks4a", @"http"' '@"socks4", @"http"'
    quebrar_config porta-8888-vira-socks 'case 8888:' 'case 8889:'
    quebrar_config porta-1001-vira-http 'return @"https";' 'return @"http";'
    quebrar_config porta-comum-vira-socks4 'return @"socks5";' 'return @"socks4";'
    quebrar_config porta-local-padrao-do-parse 'c.localPort = 8899;' 'c.localPort = 8898;'
    quebrar_config porta-local-padrao-do-load '[j[@"localPort"] intValue] : 8899;' '[j[@"localPort"] intValue] : 8898;'
    quebrar_config porta-zero-passa 'port <= 0 || port > 65535' 'port < 0 || port > 65535'
    quebrar_config texto-da-faixa-de-porta 'porta fora da faixa 1-65535' 'porta fora da faixa 1-65536'
    quebrar_config casamento-parcial 'm.range.length != s.length' 'm.range.length > s.length'
    quebrar_config crase-nao-fecha "b == '\`')" "b == '\"')"
    quebrar_config barras-no-fim 'while ([s hasSuffix:@"/"])' 'if ([s hasSuffix:@"/"])'
    quebrar_config load-aceita-porta-zero 'c.port <= 0) return nil;' 'c.port < 0) return nil;'
    quebrar_config load-esquema-invalido-vira-socks4 ': @"socks5";' ': @"socks4";'
    quebrar_config save-modo-aberto '@0600' '@0644'
    quebrar_config save-sem-esquema-vira-socks4 'self.scheme ?: @"socks5"' 'self.scheme ?: @"socks4"'
    quebrar_config save-erro-sem-caminho 'não consegui gravar %@' 'nao consegui gravar %@'
}

caracterizar_sysproxy() {
    caracterizar_cenas sysproxy
    quebrar_sysproxy porta-do-proxy 'proxies[@"HTTPPort"] = @(port);' 'proxies[@"HTTPPort"] = @(port + 1);'
    quebrar_sysproxy https-desligado 'proxies[@"HTTPSEnable"] = @1;' 'proxies[@"HTTPSEnable"] = @0;'
    quebrar_sysproxy socks-nao-sai-do-apply '[proxies removeObjectForKey:@"SOCKSPort"];' ''
    quebrar_sysproxy excecoes-sem-rede-local '@[@"*.local", @"169.254/16"]' '@[@"*.local"]'
    quebrar_sysproxy excecoes-sempre-trocadas 'if (!proxies[@"ExceptionsList"]) {' 'if (1) {'
    quebrar_sysproxy clear-deixa-socks '@"SOCKSEnable", @"SOCKSProxy", @"SOCKSPort"]) {' '@"SOCKSEnable", @"SOCKSProxy"]) {'
    quebrar_sysproxy tipo-do-wifi '@"IEEE80211"' '@"IEEE80212"'
    quebrar_sysproxy hardware-do-wifi '@"AirPort"' '@"AirPort2"'
    quebrar_sysproxy nome-do-wifi '[svc[@"UserDefinedName"] isEqualToString:@"Wi-Fi"]) return YES;' '[svc[@"UserDefinedName"] isEqualToString:@"Wi-Fi2"]) return YES;'
    quebrar_sysproxy aviso-do-lock '(lock também falhou)' '(sem lock)'
    quebrar_sysproxy texto-do-apply 'SCPreferencesApplyChanges falhou' 'SCPreferencesApplyChanges quebrou'
    quebrar_sysproxy texto-sem-wifi-no-clear 'if (!found) {
            if (error) *error = @"serviço Wi-Fi não encontrado no sistema";
        } else {
            ok = commit(prefs, services, error);
        }
    }

    if (locked) SCPreferencesUnlock(prefs);
    CFRelease(prefs);
    return ok;
}

NSDictionary *SysProxyCurrent' 'if (!found) {
            if (error) *error = @"serviço Wi-Fi ausente";
        } else {
            ok = commit(prefs, services, error);
        }
    }

    if (locked) SCPreferencesUnlock(prefs);
    CFRelease(prefs);
    return ok;
}

NSDictionary *SysProxyCurrent'
    quebrar_sysproxy current-devolve-vazio 'result = svc[@"Proxies"];' 'result = @{};'
}

caracterizar_comandos() {
    caracterizar_cenas comandos
    quebrar_comandos usage-sem-set '  novaproxy proxy set <string do proxy>' '  novaproxy proxy definir <string do proxy>'
    quebrar_comandos subcomando-proxyd 'strcmp(argv[1], "proxyd")' 'strcmp(argv[1], "proxyx")'
    quebrar_comandos status-com-uid-renomeado 'printf("%s local=%d upstream=%s daemon=%s wifi=%s uid=%d\n",' 'printf("%s local=%d upstream=%s daemon=%s wifi=%s euid=%d\n",'
    quebrar_comandos rotulo-sem-porta '@"on %@:%@", host, p[@"HTTPPort"] ?: @"?"' '@"on %@:%@", host, p[@"HTTPPort"] ?: @"-"'
    quebrar_comandos rotulo-ignora-desligado 'if ([p[@"HTTPEnable"] intValue] == 0) return @"off";' ''
    quebrar_comandos set-erro-de-gravacao-vira-aviso 'fprintf(stderr, "erro: %s\n", err.UTF8String);
        return 2;
    }

    restart_daemon' 'fprintf(stderr, "aviso: %s\n", err.UTF8String);
        return 2;
    }

    restart_daemon'
    quebrar_comandos set-daemon-nao-sobe-vira-outro-codigo 'novaproxy.log)\n", cfg.localPort);
        return 3;' 'novaproxy.log)\n", cfg.localPort);
        return 30;'
    quebrar_comandos set-aviso-de-esquema 'aviso: a string não dizia o esquema' 'aviso: a string nao dizia o esquema'
    quebrar_comandos set-wifi-desligado-sem-aviso 'if (wifi == 0) fprintf(stderr, "aviso: Wi-Fi desligado no momento\n");' ''
    quebrar_comandos set-ok-sem-porta-local 'printf("ok %s://%s:%d via 127.0.0.1:%d wifi=%s\n"' 'printf("ok %s://%s:%d via 127.0.0.2:%d wifi=%s\n"'
    quebrar_comandos reapply-sem-configuracao 'printf("sem proxy configurado\n")' 'printf("sem configuracao\n")'
    quebrar_comandos reapply-erro 'erro ao reaplicar no Wi-Fi' 'erro ao reaplicar'
    quebrar_comandos clear-ok 'printf("ok cleared\n")' 'printf("ok limpo\n")'
    quebrar_comandos check-sem-daemon 'proxy local não está escutando' 'proxy local nao esta escutando'
    quebrar_comandos check-pelo-sistema 'if (!useSystem) conf.connectionProxyDictionary = proxy;' 'conf.connectionProxyDictionary = proxy;'
    quebrar_comandos check-limite-de-resposta 'conf.timeoutIntervalForResource = 25;' 'conf.timeoutIntervalForResource = 26;'
    quebrar_comandos check-sem-resposta 'sem resposta' 'sem retorno'
    quebrar_comandos check-sem-limpar-espacos 'stringByTrimmingCharactersInSet:[NSCharacterSet whitespaceAndNewlineCharacterSet]].UTF8String' 'stringByTrimmingCharactersInSet:[NSCharacterSet characterSetWithCharactersInString:@"x"]].UTF8String'
    quebrar_comandos proxyd-mensagem 'aguardando configuração...' 'aguardando a configuração...'
    quebrar_comandos proxyd-aviso-a-cada-doze 'waits++ % 12 == 0' 'waits++ % 11 == 0'
    quebrar_comandos proxyd-espera-cinco 'sleep(5);' 'sleep(6);'
}

: > "$RELATORIO"
caracterizar_parser
caracterizar_upstream
caracterizar_roteiro socks5_test
caracterizar_roteiro upstream_roteiros_test
caracterizar_roteiro forwarder_test "$D/../Forwarder.m" "$D/../ProxyConfig.m"
caracterizar_config
caracterizar_sysproxy
caracterizar_comandos

if grep -q "NÃO MUDOU NENHUMA CENA" "$RELATORIO"; then
    grep "NÃO MUDOU NENHUMA CENA" "$RELATORIO"
    echo "CARACTERIZAÇÃO: HÁ QUEBRA QUE NÃO MORDEU"
    exit 1
fi

if [ "${1:-}" = "--gravar" ]; then
    cp "$RELATORIO" "$D/caracterizacao.esperado.txt"
    echo "CARACTERIZAÇÃO: gravada"
elif diff -u "$D/caracterizacao.esperado.txt" "$RELATORIO"; then
    echo "CARACTERIZAÇÃO: TODAS AS CENAS IGUAIS"
else
    echo "CARACTERIZAÇÃO: DIFERENÇA ACIMA"
    exit 1
fi
