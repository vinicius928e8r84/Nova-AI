#import "sc_palco.h"
#import "../SysProxy.h"

static const RespostasDoSistema tudo_certo = { YES, YES, YES, YES, YES };

static NSDictionary *servico_wifi_pelo_nome(void) {
    return @{ @"UserDefinedName": @"Wi-Fi" };
}

static NSDictionary *servico_wifi_pelo_tipo(void) {
    return @{ @"Interface": @{ @"Type": @"IEEE80211" } };
}

static NSDictionary *servico_wifi_pelo_hardware(void) {
    return @{ @"Interface": @{ @"Hardware": @"AirPort", @"Type": @"Ethernet" } };
}

static NSDictionary *servico_wifi_pelo_nome_da_interface(void) {
    return @{ @"Interface": @{ @"UserDefinedName": @"Wi-Fi" } };
}

static NSDictionary *servico_de_cabo(void) {
    return @{ @"UserDefinedName": @"Ethernet", @"Interface": @{ @"Type": @"Ethernet", @"Hardware": @"Ethernet" },
              @"Proxies": @{ @"HTTPEnable": @1, @"HTTPProxy": @"cabo.exemplo.com", @"HTTPPort": @3128 } };
}

static NSDictionary *wifi_com_proxies_antigos(void) {
    return @{ @"UserDefinedName": @"Wi-Fi",
              @"Proxies": @{ @"SOCKSEnable": @1, @"SOCKSProxy": @"antigo.exemplo.com", @"SOCKSPort": @1080,
                             @"ExceptionsList": @[@"*.exemplo.com"], @"FTPEnable": @1, @"HTTPEnable": @0 } };
}

static NSDictionary *wifi_com_proxies_que_nao_sao_dicionario(void) {
    return @{ @"UserDefinedName": @"Wi-Fi", @"Proxies": @"texto" };
}

static NSString *sem_quebra_de_linha(id valor) {
    if (!valor) return @"nil";
    NSData *dados = [NSJSONSerialization dataWithJSONObject:valor options:NSJSONWritingSortedKeys error:nil];
    return [[NSString alloc] initWithData:dados encoding:NSUTF8StringEncoding];
}

static void mostrar_chamadas(void) {
    printf("  chamadas: %s\n", [sc_chamadas_feitas() componentsJoinedByString:@", "].UTF8String);
}

static void mostrar_resultado(const char *operacao, BOOL ok, NSString *erro) {
    printf("  %s => ok=%d erro=%s\n", operacao, ok, (erro ?: @"-").UTF8String);
    mostrar_chamadas();
    printf("  gravado: %s\n", sem_quebra_de_linha(sc_servicos_gravados()).UTF8String);
}

static void aplicar_na_cena(NSDictionary *servicos, RespostasDoSistema respostas) {
    sc_preparar(servicos, respostas);
    NSString *erro = nil;
    BOOL ok = SysProxyApply(@"127.0.0.1", 8899, &erro);
    mostrar_resultado("apply", ok, erro);
}

static void limpar_na_cena(NSDictionary *servicos, RespostasDoSistema respostas) {
    sc_preparar(servicos, respostas);
    NSString *erro = nil;
    BOOL ok = SysProxyClear(&erro);
    mostrar_resultado("clear", ok, erro);
}

static void ler_na_cena(NSDictionary *servicos, RespostasDoSistema respostas) {
    sc_preparar(servicos, respostas);
    NSDictionary *atual = SysProxyCurrent();
    printf("  current => %s\n", sem_quebra_de_linha(atual).UTF8String);
    mostrar_chamadas();
}

static void cena(const char *nome, NSDictionary *servicos, RespostasDoSistema respostas) {
    printf("cena %s\n", nome);
    aplicar_na_cena(servicos, respostas);
    limpar_na_cena(servicos, respostas);
    ler_na_cena(servicos, respostas);
}

static void cenas_de_servico(void) {
    cena("wifi pelo nome", @{ @"A": servico_wifi_pelo_nome() }, tudo_certo);
    cena("wifi pelo tipo", @{ @"A": servico_wifi_pelo_tipo() }, tudo_certo);
    cena("wifi pelo hardware", @{ @"A": servico_wifi_pelo_hardware() }, tudo_certo);
    cena("wifi pelo nome da interface", @{ @"A": servico_wifi_pelo_nome_da_interface() }, tudo_certo);
    cena("só cabo", @{ @"A": servico_de_cabo() }, tudo_certo);
    cena("cabo e wifi com proxies antigos", @{ @"A": servico_de_cabo(), @"B": wifi_com_proxies_antigos() }, tudo_certo);
    cena("proxies que não são dicionário", @{ @"A": wifi_com_proxies_que_nao_sao_dicionario() }, tudo_certo);
    cena("dois wifi", @{ @"A": servico_wifi_pelo_nome(), @"B": servico_wifi_pelo_tipo() }, tudo_certo);
    cena("serviço que não é dicionário", @{ @"A": @"texto", @"B": servico_wifi_pelo_nome() }, tudo_certo);
    cena("nenhum serviço", @{}, tudo_certo);
}

static void cenas_de_sistema(void) {
    NSDictionary *wifi = @{ @"A": servico_wifi_pelo_nome() };
    cena("sem a chave de serviços", nil, tudo_certo);
    cena("serviços que não são dicionário", (NSDictionary *)@[@1], tudo_certo);
    cena("o sistema não cria as preferências", wifi, (RespostasDoSistema){ NO, YES, YES, YES, YES });
    cena("o sistema não dá o lock", wifi, (RespostasDoSistema){ YES, NO, YES, YES, YES });
    cena("o sistema não grava o valor", wifi, (RespostasDoSistema){ YES, YES, NO, YES, YES });
    cena("o sistema não confirma", wifi, (RespostasDoSistema){ YES, YES, YES, NO, YES });
    cena("o sistema não aplica", wifi, (RespostasDoSistema){ YES, YES, YES, YES, NO });
    cena("sem lock e sem confirmar", wifi, (RespostasDoSistema){ YES, NO, YES, NO, YES });
    cena("sem lock e sem gravar", wifi, (RespostasDoSistema){ YES, NO, NO, YES, YES });
    cena("sem lock e sem aplicar", wifi, (RespostasDoSistema){ YES, NO, YES, YES, NO });
}

static void cena_sem_destino_de_erro(void) {
    sc_preparar(@{}, tudo_certo);
    BOOL aplicou = SysProxyApply(@"127.0.0.1", 8899, NULL);
    BOOL limpou = SysProxyClear(NULL);
    printf("sem destino de erro => apply=%d clear=%d\n", aplicou, limpou);
    sc_preparar(nil, (RespostasDoSistema){ NO, NO, NO, NO, NO });
    printf("sem destino de erro e sem sistema => apply=%d clear=%d\n", SysProxyApply(@"127.0.0.1", 8899, NULL), SysProxyClear(NULL));
}

static void cena_de_destino_diferente(void) {
    sc_preparar(@{ @"A": servico_wifi_pelo_nome() }, tudo_certo);
    NSString *erro = nil;
    BOOL ok = SysProxyApply(@"192.0.2.7", 1234, &erro);
    mostrar_resultado("apply em outro destino", ok, erro);
}

int main(void) { @autoreleasepool {
    cenas_de_servico();
    cenas_de_sistema();
    cena_sem_destino_de_erro();
    cena_de_destino_diferente();
    return 0;
} }
