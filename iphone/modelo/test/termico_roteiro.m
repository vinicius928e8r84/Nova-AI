#import <Foundation/Foundation.h>
#import <string.h>
#import <sys/stat.h>
#import <sys/time.h>

void DefinirEstadoReal(NSInteger estado);
IMP GanchoDoThermalState(void);
unsigned long TotalDeGanchosInstalados(void);
const char *NomeDoSeletorGanchado(void);
const char *NomeDaClasseGanchada(void);

typedef struct {
    const char *nome;
    const char *conteudo;
    double idadeEmSegundos;
    NSInteger estadoReal;
    NSInteger estadoEsperado;
    NSUInteger preencherAte;
} CenaDoTermico;

#define VALENDO(estado) "{\"enabled\":true,\"thermalState\":" #estado ",\"validForSeconds\":90}"
#define SEM_ARQUIVO NULL

static const CenaDoTermico kCenas[] = {
    { "degrau-1", VALENDO(1), 0, 0, 1, 0 },
    { "degrau-2", VALENDO(2), 0, 0, 2, 0 },
    { "degrau-0", VALENDO(0), 0, 2, 0, 0 },
    { "degrau-3", VALENDO(3), 0, 0, 3, 0 },
    { "ainda-no-prazo", VALENDO(2), 80, 0, 2, 0 },
    { "sem-arquivo", SEM_ARQUIVO, 0, 1, 1, 0 },
    { "desabilitado", "{\"enabled\":false,\"thermalState\":2,\"validForSeconds\":90}", 0, 1, 1, 0 },
    { "habilitado-como-texto", "{\"enabled\":\"true\",\"thermalState\":2,\"validForSeconds\":90}", 0, 1, 1, 0 },
    { "habilitado-como-numero", "{\"enabled\":1,\"thermalState\":2,\"validForSeconds\":90}", 0, 1, 1, 0 },
    { "venceu", VALENDO(2), 100, 1, 1, 0 },
    { "venceu-faz-muito-tempo", VALENDO(2), 86400, 1, 1, 0 },
    { "data-no-futuro", VALENDO(2), -3600, 1, 1, 0 },
    { "sem-prazo", "{\"enabled\":true,\"thermalState\":2}", 0, 1, 1, 0 },
    { "prazo-como-texto", "{\"enabled\":true,\"thermalState\":2,\"validForSeconds\":\"90\"}", 0, 1, 1, 0 },
    { "sem-estado", "{\"enabled\":true,\"validForSeconds\":90}", 0, 1, 1, 0 },
    { "estado-como-texto", "{\"enabled\":true,\"thermalState\":\"2\",\"validForSeconds\":90}", 0, 1, 1, 0 },
    { "estado-acima-do-maior", VALENDO(4), 0, 1, 1, 0 },
    { "estado-negativo", VALENDO(-1), 0, 1, 1, 0 },
    { "json-quebrado", "isto não é JSON", 0, 1, 1, 0 },
    { "json-que-e-lista", "[1,2]", 0, 1, 1, 0 },
    { "arquivo-vazio", "", 0, 1, 1, 0 },
    { "arquivo-grande-demais", VALENDO(2), 0, 1, 1, 600 },
    { "muda-para-1", VALENDO(1), 0, 0, 1, 0 },
    { "muda-para-2", VALENDO(2), 0, 0, 2, 0 },
    { "fecha-a-camera", "{\"enabled\":false}", 0, 1, 1, 0 },
};

static NSString *CaminhoDoControle(void) {
    return @(getenv("NOVATHERMAL_CONTROLE"));
}

static NSInteger LerComoOApp(void) {
    return ((NSInteger (*)(id, SEL))GanchoDoThermalState())(nil, NSSelectorFromString(@"thermalState"));
}

static void EnvelhecerOControle(double segundos) {
    time_t quando = time(NULL) - (time_t)segundos;
    struct timespec datas[2] = { { quando, 0 }, { quando, 0 } };
    utimensat(AT_FDCWD, CaminhoDoControle().UTF8String, datas, 0);
}

static NSString *ConteudoDaCena(const CenaDoTermico *cena) {
    NSString *texto = @(cena->conteudo);
    return cena->preencherAte ? [texto stringByPaddingToLength:cena->preencherAte withString:@" " startingAtIndex:0] : texto;
}

static void GravarOControleDaCena(const CenaDoTermico *cena) {
    unlink(CaminhoDoControle().UTF8String);
    if (!cena->conteudo) return;
    [ConteudoDaCena(cena) writeToFile:CaminhoDoControle() atomically:NO encoding:NSUTF8StringEncoding error:nil];
    EnvelhecerOControle(cena->idadeEmSegundos);
}

static BOOL ExecutarCena(const CenaDoTermico *cena) {
    GravarOControleDaCena(cena);
    DefinirEstadoReal(cena->estadoReal);
    NSInteger lido = LerComoOApp();
    BOOL certa = lido == cena->estadoEsperado;
    printf("%s: %s (real %ld, app %ld, esperado %ld)\n", certa ? "ok" : "DIVERGE", cena->nome, (long)cena->estadoReal, (long)lido, (long)cena->estadoEsperado);
    return certa;
}

static BOOL ConferirOGancho(void) {
    BOOL certo = TotalDeGanchosInstalados() == 1 && strcmp(NomeDaClasseGanchada(), "NSProcessInfo") == 0 && strcmp(NomeDoSeletorGanchado(), "thermalState") == 0;
    printf("%s: um gancho em NSProcessInfo thermalState (instalados %lu em %s %s)\n", certo ? "ok" : "DIVERGE", TotalDeGanchosInstalados(), NomeDaClasseGanchada(), NomeDoSeletorGanchado());
    return certo;
}

int main(void) {
    @autoreleasepool {
        int divergencias = ConferirOGancho() ? 0 : 1;
        for (size_t i = 0; i < sizeof(kCenas) / sizeof(kCenas[0]); i++) divergencias += ExecutarCena(&kCenas[i]) ? 0 : 1;
        unlink(CaminhoDoControle().UTF8String);
        printf("divergências: %d\n", divergencias);
        return divergencias ? 1 : 0;
    }
}
