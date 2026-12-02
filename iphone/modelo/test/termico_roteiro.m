#import <Foundation/Foundation.h>
#import <sys/stat.h>
#import <string.h>
#import <sys/time.h>

void DefinirEstadoReal(NSInteger estado);
IMP GanchoDoThermalState(void);
unsigned long TotalDeGanchosInstalados(void);
const char *NomeDoSeletorGanchado(void);
const char *NomeDaClasseGanchada(void);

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

static int divergencias;

static void Cena(NSString *nome, NSString *conteudo, double idade, NSInteger real, NSInteger esperado) {
    unlink(CaminhoDoControle().UTF8String);
    if (conteudo) {
        [conteudo writeToFile:CaminhoDoControle() atomically:NO encoding:NSUTF8StringEncoding error:nil];
        EnvelhecerOControle(idade);
    }
    DefinirEstadoReal(real);
    NSInteger lido = LerComoOApp();
    if (lido != esperado) divergencias++;
    printf("%s: %s (real %ld, app %ld, esperado %ld)\n", lido == esperado ? "ok" : "DIVERGE", nome.UTF8String, (long)real, (long)lido, (long)esperado);
}

static void CenasDoControleValido(void) {
    Cena(@"degrau-1", @"{\"enabled\":true,\"thermalState\":1,\"validForSeconds\":90}", 0, 0, 1);
    Cena(@"degrau-2", @"{\"enabled\":true,\"thermalState\":2,\"validForSeconds\":90}", 0, 0, 2);
    Cena(@"degrau-0", @"{\"enabled\":true,\"thermalState\":0,\"validForSeconds\":90}", 0, 2, 0);
    Cena(@"degrau-3", @"{\"enabled\":true,\"thermalState\":3,\"validForSeconds\":90}", 0, 0, 3);
    Cena(@"ainda-no-prazo", @"{\"enabled\":true,\"thermalState\":2,\"validForSeconds\":90}", 80, 0, 2);
}

static void CenasQueDevolvemOReal(void) {
    Cena(@"sem-arquivo", nil, 0, 1, 1);
    Cena(@"desabilitado", @"{\"enabled\":false,\"thermalState\":2,\"validForSeconds\":90}", 0, 1, 1);
    Cena(@"habilitado-como-texto", @"{\"enabled\":\"true\",\"thermalState\":2,\"validForSeconds\":90}", 0, 1, 1);
    Cena(@"habilitado-como-numero", @"{\"enabled\":1,\"thermalState\":2,\"validForSeconds\":90}", 0, 1, 1);
    Cena(@"venceu", @"{\"enabled\":true,\"thermalState\":2,\"validForSeconds\":90}", 100, 1, 1);
    Cena(@"venceu-faz-muito-tempo", @"{\"enabled\":true,\"thermalState\":2,\"validForSeconds\":90}", 86400, 1, 1);
    Cena(@"data-no-futuro", @"{\"enabled\":true,\"thermalState\":2,\"validForSeconds\":90}", -3600, 1, 1);
    Cena(@"sem-prazo", @"{\"enabled\":true,\"thermalState\":2}", 0, 1, 1);
    Cena(@"prazo-como-texto", @"{\"enabled\":true,\"thermalState\":2,\"validForSeconds\":\"90\"}", 0, 1, 1);
    Cena(@"sem-estado", @"{\"enabled\":true,\"validForSeconds\":90}", 0, 1, 1);
    Cena(@"estado-como-texto", @"{\"enabled\":true,\"thermalState\":\"2\",\"validForSeconds\":90}", 0, 1, 1);
    Cena(@"estado-acima-do-maior", @"{\"enabled\":true,\"thermalState\":4,\"validForSeconds\":90}", 0, 1, 1);
    Cena(@"estado-negativo", @"{\"enabled\":true,\"thermalState\":-1,\"validForSeconds\":90}", 0, 1, 1);
    Cena(@"json-quebrado", @"isto não é JSON", 0, 1, 1);
    Cena(@"json-que-e-lista", @"[1,2]", 0, 1, 1);
    Cena(@"arquivo-vazio", @"", 0, 1, 1);
    Cena(@"arquivo-grande-demais", [NSString stringWithFormat:@"{\"enabled\":true,\"thermalState\":2,\"validForSeconds\":90,\"sobra\":\"%@\"}", [@"" stringByPaddingToLength:600 withString:@"x" startingAtIndex:0]], 0, 1, 1);
}

static void CenaDoControleQueMuda(void) {
    Cena(@"muda-para-1", @"{\"enabled\":true,\"thermalState\":1,\"validForSeconds\":90}", 0, 0, 1);
    Cena(@"muda-para-2", @"{\"enabled\":true,\"thermalState\":2,\"validForSeconds\":90}", 0, 0, 2);
    Cena(@"fecha-a-camera", @"{\"enabled\":false}", 0, 1, 1);
}

int main(int argc, char **argv) {
    @autoreleasepool {
        BOOL ganchoCerto = TotalDeGanchosInstalados() == 1 && strcmp(NomeDaClasseGanchada(), "NSProcessInfo") == 0 && strcmp(NomeDoSeletorGanchado(), "thermalState") == 0;
        if (!ganchoCerto) divergencias++;
        printf("%s: um gancho em NSProcessInfo thermalState (instalados %lu em %s %s)\n", ganchoCerto ? "ok" : "DIVERGE", TotalDeGanchosInstalados(), NomeDaClasseGanchada(), NomeDoSeletorGanchado());
        CenasDoControleValido();
        CenasQueDevolvemOReal();
        CenaDoControleQueMuda();
        unlink(CaminhoDoControle().UTF8String);
        printf("divergências: %d\n", divergencias);
        return divergencias ? 1 : 0;
    }
}
