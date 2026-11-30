#import <Foundation/Foundation.h>

typedef struct {
    BOOL cria;
    BOOL trava;
    BOOL grava;
    BOOL confirma;
    BOOL aplica;
} RespostasDoSistema;

void sc_preparar(NSDictionary *servicos, RespostasDoSistema respostas);
NSDictionary *sc_servicos_gravados(void);
NSArray<NSString *> *sc_chamadas_feitas(void);
