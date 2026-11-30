#pragma once
#import <Foundation/Foundation.h>
#include "Controle.m"
#include "Estado.m"
#include "Ganchos.m"

void MSHookMessageEx(Class classe, SEL seletor, IMP substituto, IMP *original) {}

typedef void (^Conclusao)(int32_t);

static int falhas = 0;
static NSMutableArray<NSString *> *diario;
static NSMutableArray *amostrasVivas;
static BOOL respostaDoCompleto;

static void conferir(NSString *nome, id obtido, id esperado) {
    BOOL ok = obtido == esperado || [obtido isEqual:esperado];
    printf("%s %s\n", ok ? "ok" : "FALHOU", nome.UTF8String);
    if (ok) return;
    printf("    obtido:   %s\n    esperado: %s\n", [[obtido description] UTF8String], [[esperado description] UTF8String]);
    falhas++;
}

static void aguardar(BOOL (^pronto)(void)) {
    NSDate *fim = [NSDate dateWithTimeIntervalSinceNow:3];
    while (!pronto() && [fim timeIntervalSinceNow] > 0) usleep(5000);
}

static void esperarSemEfeito(void) {
    usleep(400000);
}

static Class classeComIvars(NSString *nome, NSArray<NSArray *> *ivars) {
    Class classe = objc_getClass(nome.UTF8String);
    if (classe) return classe;
    classe = objc_allocateClassPair([NSObject class], nome.UTF8String, 0);
    for (NSArray *ivar in ivars)
        class_addIvar(classe, [ivar[0] UTF8String], [ivar[1] unsignedLongValue], [ivar[2] unsignedCharValue], [ivar[3] UTF8String]);
    objc_registerClassPair(classe);
    return classe;
}

static Class classeSimples(NSString *nome) {
    return classeComIvars(nome, @[]);
}

static void guardar(id objeto, NSString *nome, id valor) {
    objc_setAssociatedObject(objeto, sel_registerName(nome.UTF8String), valor, OBJC_ASSOCIATION_RETAIN);
}

static void definirCampo(id objeto, NSString *nome, id valor) {
    Ivar campo = class_getInstanceVariable(object_getClass(objeto), nome.UTF8String);
    const char *tipo = ivar_getTypeEncoding(campo);
    uint8_t *endereco = (uint8_t *)(__bridge void *)objeto + ivar_getOffset(campo);
    if (tipo[0] == '@') {
        object_setIvar(objeto, campo, valor);
        guardar(objeto, nome, valor);
        return;
    }
    if (tipo[0] == 'i') {
        int32_t inteiro = [valor intValue];
        memcpy(endereco, &inteiro, sizeof(inteiro));
        return;
    }
    *endereco = [valor boolValue];
}

static void registrarMetodo(Class classe, NSString *nome, NSString *tipo, id bloco) {
    SEL seletor = sel_registerName(nome.UTF8String);
    if (class_getInstanceMethod(classe, seletor)) return;
    class_addMethod(classe, seletor, imp_implementationWithBlock(bloco), tipo.UTF8String);
}

static void getterDeObjeto(Class classe, NSString *nome) {
    SEL seletor = sel_registerName(nome.UTF8String);
    registrarMetodo(classe, nome, @"@16@0:8", ^id(id self) {
        return objc_getAssociatedObject(self, seletor);
    });
}

static void getterNumerico(Class classe, NSString *nome, NSString *tipo) {
    SEL seletor = sel_registerName(nome.UTF8String);
    registrarMetodo(classe, nome, tipo, ^long long(id self) {
        return [objc_getAssociatedObject(self, seletor) longLongValue];
    });
}

static Class classeDaConfiguracao(void) {
    Class classe = classeSimples(@"ConfiguracaoDeFotoFalsa");
    getterNumerico(classe, @"settingsID", @"q16@0:8");
    getterNumerico(classe, @"captureFlags", @"i16@0:8");
    getterNumerico(classe, @"captureType", @"d16@0:8");
    getterDeObjeto(classe, @"captureStreamSettings");
    return classe;
}

static Class classeDoFluxoDaConfiguracao(void) {
    Class classe = classeSimples(@"FluxoDaConfiguracaoFalso");
    getterDeObjeto(classe, @"portType");
    getterNumerico(classe, @"expectedFrameCaptureCount", @"i16@0:8");
    getterNumerico(classe, @"expectedTimeMachineFrameCaptureCount", @"i16@0:8");
    getterNumerico(classe, @"timeMachineFrameCount", @"q16@0:8");
    return classe;
}

static id novaConfiguracao(NSNumber *identificador, id fluxos) {
    id configuracao = [classeDaConfiguracao() new];
    guardar(configuracao, @"settingsID", identificador);
    guardar(configuracao, @"captureFlags", @3);
    guardar(configuracao, @"captureType", @2);
    guardar(configuracao, @"captureStreamSettings", fluxos);
    return configuracao;
}

static id novoFluxoDaConfiguracao(id porta, NSArray<NSNumber *> *contagens) {
    id fluxo = [classeDoFluxoDaConfiguracao() new];
    guardar(fluxo, @"portType", porta);
    guardar(fluxo, @"expectedFrameCaptureCount", contagens[0]);
    guardar(fluxo, @"expectedTimeMachineFrameCaptureCount", contagens[1]);
    guardar(fluxo, @"timeMachineFrameCount", contagens[2]);
    return fluxo;
}

static Class classeDoFisico(NSNumber *enchimento) {
    NSMutableArray *ivars = [NSMutableArray array];
    for (NSUInteger i = 0; i < enchimento.unsignedIntegerValue; i++)
        [ivars addObject:@[[NSString stringWithFormat:@"_enchimento%lu", (unsigned long)i], @(sizeof(id)), @3, @"@"]];
    [ivars addObject:@[@"_captureDevice", @(sizeof(id)), @3, @"@"]];
    Class classe = classeComIvars([NSString stringWithFormat:@"FisicoFalso%@", enchimento], ivars);
    getterDeObjeto(classe, @"captureStream");
    return classe;
}

static Class classeDoFisicoComCampoEm96(void) {
    return classeDoFisico(@11);
}

static Class classeDoFisicoComCampoEm88(void) {
    return classeDoFisico(@10);
}

static id novoFisicoDaClasse(Class classe, id dispositivo, id fluxo) {
    id fisico = [classe new];
    definirCampo(fisico, @"_captureDevice", dispositivo);
    guardar(fisico, @"captureStream", fluxo);
    return fisico;
}

static id novoFisico(id dispositivo, id fluxo) {
    return novoFisicoDaClasse(classeDoFisicoComCampoEm96(), dispositivo, fluxo);
}

static Class classeDoFluxoComAviso(void) {
    Class classe = classeSimples(@"FluxoComAvisoFalso");
    registrarMetodo(classe, @"willCaptureStillImageFromFirmware", @"v16@0:8", ^(id self) {
        [diario addObject:@"aviso"];
    });
    return classe;
}

static Class classeDoFluxoSemAviso(void) {
    return classeSimples(@"FluxoSemAvisoFalso");
}

static OBSBridgeContext *novoContexto(id fisico, id grafo) {
    OBSBridgeContext *contexto = [OBSBridgeContext new];
    contexto.physical = fisico;
    contexto.graph = grafo;
    contexto.running = YES;
    contexto.masterSource = YES;
    g_contexts[[NSValue valueWithPointer:(__bridge const void *)fisico]] = contexto;
    return contexto;
}

static CMSampleBufferRef guardarAmostra(CMSampleBufferRef amostra) {
    [amostrasVivas addObject:(__bridge_transfer id)amostra];
    return amostra;
}

static CMSampleBufferRef amostraDoTamanho(CGSize tamanho) {
    CVPixelBufferRef pixels = NULL;
    CVPixelBufferCreate(kCFAllocatorDefault, tamanho.width, tamanho.height, kCVPixelFormatType_32BGRA, NULL, &pixels);
    CMVideoFormatDescriptionRef formato = NULL;
    CMVideoFormatDescriptionCreateForImageBuffer(kCFAllocatorDefault, pixels, &formato);
    CMSampleTimingInfo tempo = {kCMTimeInvalid, kCMTimeZero, kCMTimeInvalid};
    CMSampleBufferRef amostra = NULL;
    CMSampleBufferCreateReadyWithImageBuffer(kCFAllocatorDefault, pixels, formato, &tempo, &amostra);
    CFRelease(formato);
    CVPixelBufferRelease(pixels);
    return guardarAmostra(amostra);
}

static CMSampleBufferRef amostraPequena(void) {
    return amostraDoTamanho(CGSizeMake(4, 6));
}

static CMSampleBufferRef amostraSemImagem(void) {
    CMSampleBufferRef amostra = NULL;
    CMSampleBufferCreate(kCFAllocatorDefault, NULL, true, NULL, NULL, NULL, 0, 0, NULL, 0, NULL, &amostra);
    return guardarAmostra(amostra);
}

static void marcarComConfiguracao(CMSampleBufferRef amostra, NSNumber *identificador) {
    id configuracao = novaConfiguracao(identificador, nil);
    CMSetAttachment(amostra, CFSTR("BWStillImageCaptureSettings"), (__bridge CFTypeRef)configuracao, kCMAttachmentMode_ShouldPropagate);
}

static CMSampleBufferRef amostraMarcada(NSNumber *identificador) {
    CMSampleBufferRef amostra = amostraPequena();
    marcarComConfiguracao(amostra, identificador);
    return amostra;
}

static void definirMetadados(CMSampleBufferRef amostra, id metadados) {
    CMSetAttachment(amostra, CFSTR("MetadataDictionary"), (__bridge CFTypeRef)metadados, kCMAttachmentMode_ShouldPropagate);
}

static id metadadosDaAmostra(CMSampleBufferRef amostra) {
    return (__bridge id)CMGetAttachment(amostra, CFSTR("MetadataDictionary"), NULL);
}

static NSString *portaDaAmostra(CMSampleBufferRef amostra) {
    if (!amostra) return @"sem amostra";
    id metadados = metadadosDaAmostra(amostra);
    return [metadados isKindOfClass:[NSDictionary class]] ? metadados[@"PortType"] : @"sem dicionário";
}

static void originalDoDispositivo(id dispositivo, SEL seletor, id conclusao) {
    [diario addObject:@"original:preparar"];
}

static void originalDoFluxo(id fluxo, SEL seletor, id configuracao) {
    [diario addObject:@"original:fluxo"];
}

static void originalDoRenderDaMaquina(id no, SEL seletor, CMSampleBufferRef amostra, id entrada) {
    [diario addObject:[NSString stringWithFormat:@"original:render:%@", portaDaAmostra(amostra)]];
}

static void originalDoManejoDaMaquina(id no, SEL seletor, CMSampleBufferRef amostra) {
    [diario addObject:@"original:manejo"];
}

static BOOL originalDoCompletoDaMaquina(id no, SEL seletor) {
    [diario addObject:@"original:completo"];
    return respostaDoCompleto;
}

static void originalDaEmissao(id saida, SEL seletor, CMSampleBufferRef amostra) {
    [diario addObject:@"original:emitir"];
}

static void originalDoRenderDoCoordenador(id no, SEL seletor, CMSampleBufferRef amostra, id entrada) {
    [diario addObject:@"original:coordenador"];
}

static void originalDoRenderDoGNR(id no, SEL seletor, CMSampleBufferRef amostra, id entrada) {
    [diario addObject:@"original:gnr"];
}

static void zerarContadores(void) {
    g_photoPrepareBypasses = g_photoStillRequests = g_photoPortRemaps = g_photoTimeMachineHandles = 0;
    g_photoTimeMachineOutputEmits = g_photoTimeMachineCompleteChecks = g_photoTimeMachineCompleteTrue = 0;
    g_photoTimeMachineConnectionsResumed = g_photoCoordinatorRenders = g_photoSyntheticWillCaptures = 0;
    g_photoCoordinatorOutputEmits = g_photoGNRBypasses = 0;
}

static void instalarOriginaisDeTeste(void) {
    g_originalDevicePrepare = originalDoDispositivo;
    g_originalStreamPrepareStill = originalDoFluxo;
    g_originalTimeMachineRender = originalDoRenderDaMaquina;
    g_originalTimeMachineHandle = originalDoManejoDaMaquina;
    g_originalTimeMachineComplete = originalDoCompletoDaMaquina;
    g_originalOutputEmit = originalDaEmissao;
    g_originalCoordinatorRender = originalDoRenderDoCoordenador;
    g_originalGNRRender = originalDoRenderDoGNR;
}

static void zerar(void) {
    g_lock = [NSRecursiveLock new];
    g_contexts = [NSMutableDictionary new];
    g_photoRoute = [NSMutableArray new];
    if (!g_controlQueue) g_controlQueue = dispatch_queue_create("teste.foto.controle", DISPATCH_QUEUE_SERIAL);
    diario = [NSMutableArray new];
    g_enabled = YES;
    g_faulted = NO;
    g_continuous = YES;
    g_expires = 0;
    g_photoPrepareBypass = NO;
    g_physicalClass = Nil;
    zerarContadores();
    g_lastPhotoStreamSettings = g_lastTimeMachineFrame = g_lastCoordinatorState = g_lastGNRFrame = nil;
    instalarOriginaisDeTeste();
}

static Class classeDaMaquina(void) {
    Class classe = classeSimples(@"BWStillImageTimeMachineFrameCoordinatorNode");
    registrarMetodo(classe, @"outputForPortType:", @"@24@0:8@16", ^id(id self, NSString *porta) {
        return objc_getAssociatedObject(self, sel_registerName(porta.UTF8String));
    });
    return classe;
}
