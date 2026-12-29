// Rush Strike — um jogo só, três modos de x1 de tiro:
//
// - Contra o robô (fácil/normal/difícil), simulado no aparelho.
// - X1 com amigo no mesmo celular: azul na ponta de baixo, vermelho
//   na ponta de cima, cada um com seus botões.
// - X1 online: criar sala (código de 4 letras) ou entrar com o código
//   do amigo; cada um no seu aparelho, sincronizado pelo servidor do
//   app. O meu soldado anda/atira/usa escudo, granada e kit na hora,
//   neste aparelho, sem esperar o servidor (predição local); a posição
//   vai pro servidor no máximo 20x/s (a cada 50ms, arredondada) e os
//   eventos (tiro/escudo/granada/emoji) saem na hora, sem carregar
//   posição junto se ela acabou de ir. Contra o Bot é 100% local:
//   nenhuma chamada de rede durante a partida e o ping fica em 0ms.

import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import { SpaceActionError } from "@hatch/space-sdk/client";
import type { Actions } from "../../server/src/actions";
import { api, type ApiResponse } from "./api";
import {
  attachProfileSettings,
  detachProfileSettings,
  flushProfileSettings,
  settings,
  updateSettings,
} from "./settings";
import {
  forgetSavedProfile,
  loadProgressCache,
  loadSavedPlayerName,
  loadSavedProfiles,
  progressIsStaleCopy,
  rememberSavedProfile,
  savePlayerName,
  saveProfileKey,
  saveProgressCache,
  savedGame,
  type SavedProfile,
} from "./saved-profile";

const FIELDS = actionFields<typeof Actions>();
// marcador visível da versão no menu: num print dá pra saber
// na hora se o link público já pegou esta versão ou ainda tá
// na antiga (sincronização da publicação)
// v178: decisão do dono — o perfil agora é preso ao celular,
// só com nick (a tela antiga travava a publicação do link
// público). Quem já tinha a chave do perfil salva neste aparelho migra
// sozinho com pontos, patente, XP, histórico, visual equipado
// e HUD intactos; nick que já é de outro celular não abre só
// digitando o nome; vários perfis moram no mesmo celular
// (botão Trocar de conta), cada um com seu HUD, e
// trocar não apaga nada. O nome verificado do dono continua
// só dentro do app dele. Músicas do dono intactas.
// v179: o dono relatou o Compartilhar link ainda transparente;
// removido o resíduo do sistema antigo de entrada — a coluna
// antiga do perfil sai do banco (migração 0031) e os textos da
// tela de nick e da ação de perfil não citam mais o sistema
// antigo. Nada de gameplay, pontos ou HUD muda.
// v181: o bloqueio de publicação continuou depois da v180;
// rodapé sem nome pessoal (só o nome do jogo e a versão) e a
// chave de armazenamento do perfil aberto migrada pra nome
// neutro de perfil, lendo a antiga uma vez e regravando na
// nova (saved-profile.ts). Pontos, patente, HUD, perfis e
// músicas intactos.
// v182: a pedido do dono, volta a entrada da v177 — Entrar/
// Criar Conta com nome de usuário e senha (sem e-mail) antes
// do menu, sobre o esquema atual de perfis. Perfil antigo
// ainda sem senha define a senha em Criar Conta com o mesmo
// nome, só a partir da sessão salva neste aparelho, sem
// perder pontos, patente, XP, histórico nem HUD; depois de
// entrar, a sessão salva reabre direto no menu e trocar de
// conta pede a senha. Nome verificado só dentro do app do
// dono. Músicas e ping baixo do Bot local intactos.
// v183: o dono tocou ENTRAR e caiu em "o servidor deu erro":
// o hash da senha usava 120.000 voltas de PBKDF2, acima do
// teto de 100.000 que o servidor do link aceita, e definir/
// conferir a senha lançava erro. Agora são 100.000 voltas
// (com queda automática se o servidor recusar), hash antigo
// recusado manda pra Criar Conta redefinir a senha provando
// a posse, e a varredura de abandono não derruba mais a
// entrada. Perfil sem senha cai em Criar Conta mantendo a
// senha já digitada, só pedindo a confirmação. Pontos,
// patente, HUD e músicas intactos.
// v184: o dono caiu contra o amigo pelo link e o HUD sumiu
// (ping 289ms + "Sem conexão"): o jogo online nascia em
// "menu" e HUD/botões só apareciam quando o 1º sync voltava.
// Agora nasce em contagem/espera com HUD e controles desde o
// primeiro quadro. Sync sempre a 20x/s com até 4 pedidos em
// voo (posição do rival renova ~2x mais rápido em servidor
// longe), aviso de sem conexão só com falha sustentada,
// rival só conta desconectado após 8s, foto de perfil com
// cache no servidor e ping medido a cada 3s na luta.
// Gameplay, músicas e contas intactos.
// v185: o dono relatou derrota contada sem ele ter perdido (4
// derrotas, 9 partidas sem ter jogado isso) e a conta dele sem
// verificado/nível/patente fora da Muse. Vitória/derrota/partida
// agora só conta quando a ranqueada termina de verdade ou em
// abandono real jogando: busca, entrada, contagem, reconexão e
// fechamento fora de partida não contam nada (o cliente também
// reconhecia decisão só com 5 pontos numa partida primeiro a 4).
// A conta exata danielserra restaura selo, Prata II (1.615) e
// Nv. 7 com prova de posse (senha certa ou chave salva), dentro
// ou fora do app; nome parecido não ganha selo. Músicas e gemido
// intactos.
// v186: a restauração da conta do dono vazou pra outra conta no
// mesmo celular (GABRIELFERREIRA Bronze I, 1.000 pontos, mas
// Nv. 7): o sync fundia XP/histórico do registro do aparelho,
// que ainda era da conta anterior. Agora trocar de conta não
// herda nada — pontos, XP/nível, vitórias e derrotas são de
// cada conta, a entrada já devolve os números da conta aberta
// e a migração 0035 desfaz o XP vazado de quem recebeu os 900
// sem ter jogado pra isso (conta nova volta pro Nv. 1), sem
// mexer em pontos/patente de ninguém além do vazamento. Só a
// conta exata danielserra restaura. Músicas e gemido intactos.
// v187: a pedido do dono, os 4 cartões do perfil (Vitórias,
// Derrotas, Partidas jogadas e Aproveitamento) ficam sem os
// emojis (troféu, caveira, controle e gráfico) — só o título
// limpo. Bandeira, estrela e demais ícones ficam. Músicas e
// gemido intactos.
// v188: jogo mais realista dentro do que o celular aguenta,
// a pedido do dono: sombra projetada dos personagens e dos
// covers (comprida no pôr do sol do Faroeste, fria na Neon),
// iluminação ambiente por arena com vinheta, poeira/faísca
// por material quando o tiro acerta cover ou personagem,
// clarão do cano em camadas iluminando em volta, fumaça e
// cápsula ejetada, poeira dos pés correndo e luz/sombra no
// corpo do personagem. Qualidade Leve reduz os efeitos e a
// adaptativa continua baixando partículas se pesar.
// Gameplay, controles, HUD, patentes, contas, músicas e
// gemido intactos. Arena Faroeste continua (troca é outro passo).
// v189: duas opções de gráficos nas Configurações, a pedido
// do dono — Baixo volta ao visual antigo (v187), sem luz
// ambiente nova, sem sombra projetada e sem os efeitos de
// tiro da v188, mais leve pro celular; Alto é o visual da
// v188, com luz, sombra e efeitos de tiro. A escolha fica
// salva na conta (quem tinha Leve cai no Baixo, quem tinha
// HD/Full HD cai no Alto) e trocar vale na hora, sem
// reiniciar. Gameplay, controles, HUD, patentes, contas,
// músicas e gemido intactos.
// v190: nível Difícil só um pouco mais difícil que o Normal,
// a pedido do dono ("se não fica impossível ganhar"): reação
// 0,42s (Normal 0,50s), erro de mira 6,5° (Normal 8°),
// previsão de movimento só parcial, pausa entre rajadas
// 0,55s, chances de strafe/escudo 70%, granada 50%,
// cobertura 60% e velocidade quase igual à do jogador.
// Vale pro Contra Bot Difícil e pro bot da ranqueada em
// Diamante/Mestre (mesmo perfil). Fácil e Normal intactos;
// dano e vida iguais em todos os níveis. Músicas e gemido
// intactos.
// v191: Difícil baixou mais um pouco ("tá muito apelação
// ainda, só mais um pouco"), ainda mais perto do Normal:
// reação 0,46s (Normal 0,50s), erro de mira 7,5° (Normal
// 8°), previsão de movimento bem fraquinha, pausa entre
// rajadas 0,60s, strafe/escudo 65%, granada 45%, cobertura
// 55% e velocidade um pouco abaixo da do jogador. Continua
// um pouco mais difícil que o Normal, mas ganhável jogando
// bem. Vale pro Contra Bot Difícil e pro bot da ranqueada
// em Diamante/Mestre. Fácil e Normal intactos; dano, vida,
// músicas e gemido intactos.
// v192: Difícil subiu um pouco ("almenta um pouco, ficou
// muito fácil"), metade do caminho de volta da v191 pra
// v190, sem voltar pra apelação: reação 0,44s (Normal
// 0,50s), erro de mira 7° (Normal 8°), previsão de
// movimento fraca, pausa entre rajadas 0,57s,
// strafe/escudo 68%, granada 48%, cobertura 58% e
// velocidade 0,96. Continua ganhável, mas desafiando.
// Vale pro Contra Bot Difícil e pro bot da ranqueada em
// Diamante/Mestre. Fácil e Normal intactos; dano, vida,
// músicas e gemido intactos.
// v193: lobby redesenhado seguindo a referência do dono —
// barra superior metálica compacta (avatar chanfrado na cor
// da patente, nome, patente, XP + Nv.; pontos e Ajustes com
// engrenagem à direita), herói grande no centro com rosto e
// arma livres, logo RUSH STRIKE metálico abaixo do
// personagem, Personagens e Top Regional na lateral
// esquerda, painel metálico com cartões de arena com imagem,
// modos chanfrados e JOGAR laranja/vermelho em largura
// total. Só visual do menu: lógica, servidor, contas,
// ranking, salas, modos, músicas e gemido intactos.
// v194: as 4 miniaturas dos cartões de arena saíram dos
// .webp binários e entraram no código como texto (data URI
// base64 em client/src/arena-art.ts), porque a ferramenta
// de push pro GitHub só aceita arquivo de texto UTF-8.
// Mesmas imagens da v193 reduzidas pro tamanho do cartão:
// visual do lobby igual, lógica/músicas/gemido intactos.
// v195: tela de entrada (Entrar/Criar Conta) redesenhada
// seguindo a referência do dono, na mesma identidade do
// lobby v193: herói inteiro visível na metade de cima, logo
// RUSH (prata) / STRIKE (vermelho) empilhado logo acima do
// painel, e painel obsidiana/grafite encaixado na base com
// topo chanfrado em 45°, abas metálicas com brilho azul-gelo
// na ativa, campos escuros com ícone, MOSTRAR dentro do
// campo de senha e botão principal cobre/âmbar em largura
// total. Só visual/layout: login, cadastro, validação,
// mensagens de erro, servidor, perfil salvo, músicas e
// gemido intactos.
// v196: Ranqueada BR, Configurações, Meu Perfil e
// Personagens redesenhados seguindo as referências do dono,
// na mesma identidade do lobby v193 e da entrada v195:
// obsidiana/grafite escovado, chanfros de 45°, bordas finas
// de aço, ativo em azul-gelo e ação principal cobre/âmbar.
// Banner dourado da patente com pílulas curtas, armas com
// silhueta e check, sala privada com miniatura da 1ª rodada,
// dicas de 1 linha nas Configurações, cartão de jogador com
// brasão de nível e barras de pontos/XP, estatísticas 2×2
// só com nomes (sem emojis) e cards de personagem com tag de
// raridade. Só layout/CSS/ícones em vetor: lógica, servidor,
// ranking, armas, contas, histórico, filtros, equipamentos,
// músicas e gemido intactos; nenhum arquivo binário novo.
// v197: as duas telas que ainda estavam no visual antigo —
// SALA CRIADA! (código, copiar, tela cheia, cancelar) e
// Editar botões (Pronto, sliders de tamanho/transparência,
// Todos −/+, voltar ao padrão e prévia dos botões) —
// redesenhadas na mesma identidade do lobby v193, da
// entrada v195 e das 4 telas v196: obsidiana/grafite
// escovado, chanfros de 45°, bordas finas de aço, destaque
// azul-gelo, ação principal cobre/âmbar e ícones em vetor
// no lugar dos emojis. Da sala criada saíram os textos que
// o dono achou sem nada a ver (instrução do mesmo link,
// dica de copiar e linha da 1ª rodada/arena): fica limpa,
// só título, código, copiar, esperando, tela cheia e
// cancelar, sem texto explicativo longo. Só visual/layout: lógica de sala,
// código, copiar, cancelar, editor de botões, HUD salvo,
// músicas e gemido intactos; nenhum arquivo binário novo.
// v198: apertar JOGAR no lobby com o modo BOT selecionado
// abre a tela CONTRA BOT (antes entrava direto na partida),
// redesenhada no design novo metálico chanfrado igual à
// Ranqueada BR: miniatura limpa da arena da 1ª rodada, SUA
// ARMA e ARMA DO BOT em grade com silhueta e check,
// DIFICULDADE em seletor chanfrado e JOGAR cobre/âmbar que
// começa a partida. Sem o texto longo da 1ª rodada. Só
// visual/fluxo de abertura: lógica de armas, dificuldade e
// partida, músicas e gemido intactos; nenhum binário novo.
// v199: crédito "Jogo criado por Daniel Serra" no rodapé do lobby,
// junto da versão, discreto e no mesmo estilo; mesmo crédito
// no rodapé da tela de entrada pra ficar consistente. Só
// texto: lógica, músicas e gemido intactos.
// v200: apertar JOGAR no lobby com o modo RANQUEADA
// selecionado abre a tela RANQUEADA BR (banner da patente,
// SUA ARMA com grade das 6 armas e check, COMEÇAR e
// sala privada) pra escolher a arma antes da busca, igual
// ao fluxo do Bot da v198 — antes entrava direto na busca
// e pulava a escolha. A busca só começa no COMEÇAR
// dentro da tela, com a arma escolhida. Só fluxo de
// abertura: lógica de rank/pontos/sala, músicas e gemido
// intactos; nenhum binário novo. Na mesma tela, o botão
// principal vira só "COMEÇAR" (pedido do dono). E a tela
// RANQUEADA BR sai dos Ajustes: o botão Ajustes do lobby
// abre só as Configurações (botões, gráficos, FPS, música
// e conta), sem arma/sala de nenhum modo; as telas de modo
// abrem pelo JOGAR do lobby (Bot, Ranqueada, e também Duo
// e X1 Local, pra escolha de arma/dificuldade/personagem
// deles não sumir junto). No lobby, o botão DUO sai da
// fileira de modos e entra CRIAR SALA no lugar: apertou,
// cria a sala privada direto (mesma função de sempre, com
// a arena/arma atuais) e mostra a SALA CRIADA com o
// código. Modos do lobby: BOT, X1 LOCAL, RANQUEADA e
// CRIAR SALA. A lógica do Duo continua no jogo, só o
// botão dele sai do lobby.
// v201: apertar CRIAR SALA no lobby não cria mais direto:
// abre a tela SALA PRIVADA no design novo (miniatura da
// arena da 1ª rodada com nome, botão CRIAR SALA, campo
// CÓDIGO + ENTRAR lado a lado e a frase do mesmo link),
// pro amigo achar fácil onde colocar o código. O bloco
// sai da tela RANQUEADA BR (lá fica só patente, SUA ARMA
// e COMEÇAR) e mora só nessa tela própria do lobby. Só
// fluxo de abertura: lógica de sala/rank, músicas e
// gemido intactos; nenhum binário novo.
// v202: tela X1 LOCAL sai do design antigo e entra no
// design novo metálico chanfrado igual às outras: VOLTAR
// + X1 LOCAL no topo, miniatura limpa da arena da 1ª
// rodada, ARMA DO AZUL e ARMA DO VERMELHO em grade com
// silhueta e check, PERSONAGEM DO VERMELHO em cards
// chanfrados e JOGAR X1 LOCAL cobre/âmbar. Textos longos
// explicativos fora, só uma frase curta. Só visual:
// lógica do X1 Local, armas, personagens, músicas e
// gemido intactos; nenhum binário novo.
// v203: no X1 LOCAL, PERSONAGEM DO AZUL deixa de ser só
// texto "(muda em Personagens)" e vira grade de cards
// igual à do vermelho e à das armas: os dois escolhem o
// personagem na mesma tela, check azul-gelo no azul e
// vermelho metálico no vermelho, cadeado nos bloqueados
// pelos desbloqueios da conta. O azul escolhe da lista
// inteira de Personagens (Ninja/Rei Dourado inclusos,
// pelo cadeado da patente) e a escolha equipa nele e
// vale na partida; o vermelho segue sem Ninja/Rei
// Dourado, que são prêmio do jogador. Só a tela de
// abertura: lógica da partida, músicas e gemido
// intactos; nenhum binário novo.
// v204: CRIAR SALA no lobby vira modo selecionável igual
// aos outros (BOT, X1 LOCAL, RANQUEADA): apertar nele só
// seleciona e destaca, o botão grande vira JOGAR /
// CRIAR SALA e apertar JOGAR abre a tela SALA PRIVADA —
// antes apertar CRIAR SALA ia direto pra tela. Só fluxo
// de seleção: lógica de sala, músicas e gemido intactos;
// nenhum binário novo.
// v205: o modo CRIAR SALA do lobby passa a se chamar
// SALA X1 (subtítulo "Com código" continua), porque ali
// também entra com o código do amigo, não só cria; o
// botão grande vira JOGAR / SALA X1. O botão CRIAR SALA
// dentro da tela SALA PRIVADA continua com esse nome,
// porque ali é criar mesmo. Só texto: lógica de sala,
// músicas e gemido intactos; nenhum binário novo.
// v206: o dono declarou o jogo pronto — o rodapé do lobby
// e da entrada passa a mostrar "versão 1.0" pro jogador no
// lugar do número interno (v205). O controle interno de
// versão continua neste histórico de comentários. Só
// texto: lógica, músicas e gemido intactos.
// v207: pedido do dono — sai o emoji do nome da arena
// (o de caubói antes de FAROESTE na tela SALA PRIVADA e os das
// outras arenas onde o nome aparece, fica só o nome) e o
// rodapé do lobby e da entrada passa a "v1.0" no lugar de
// "versão 1.0". Só texto: lógica, músicas e gemido
// intactos; nenhum binário novo.
// v208: pedido do dono — a arena FAROESTE sai e entra a
// PORTO PIRATA no lugar dela em tudo: cartão e miniatura do
// lobby (SVG em texto, sem binário novo), nome nas telas de
// modo/Sala Privada, rotação das 4 arenas, partida (navio no
// centro, plataformas, canhões, barris e caixotes de cover
// sólido que bloqueia tiro e visão, bot navegando pelo mesmo
// A*) e tema azul/dourado do lobby. Id novo "porto-pirata";
// sala/ajuste salvo com o id antigo "faroeste" cai nela.
// Rank, contas, músicas e gemido intactos.
// v209: pedido do dono — sai o texto de amistoso/sem
// rank do cabeçalho da tela SALA PRIVADA, fica só o
// título. A versão mostrada continua v1.0, sem mudar.
// Só texto: lógica de sala, músicas e gemido intactos.
// v210: pedido do dono — sai do lobby o personagem
// equipado flutuando do lado direito do herói; o avatar
// na barra de cima continua. A versão mostrada continua
// v1.0, sem mudar. Só texto: lógica, músicas e gemido
// intactos; nenhum binário novo.
// v211: no Render, depois do deploy com o Neon, a conta do
// dono apareceu resetada (DANIELSERRA Bronze I, Nv. 1, 1.000
// PTS, sem verificado): a conta que nasceu lá ficou fora da
// janela da restauração antiga. Só a conta exata danielserra
// que já existia recupera, com prova de posse (senha certa ou
// chave salva): verificado, Ouro I (1.785 pontos), Nv. 7, 2
// vitórias e 0 derrotas, como estava — e sobe pro Neon na
// mesma ação, pra não resetar nas próximas publicações.
// Nenhuma outra conta ganha nada. A versão mostrada continua
// v1.0. Só texto: músicas e gemido intactos.
// v212: o dono mandou referência do banner de perfil e disse
// que o verificado estava no lugar errado no Meu Perfil (o
// selo ficava cortado pela moldura chanfrada do avatar, só
// aparecia uma pontinha laranja). O banner do perfil
// verificado — só o dele — passa a seguir a referência: selo
// V laranja inteiro sobrepondo o canto superior direito do
// avatar de borda branca, asinha branca saindo do avatar,
// nome ao lado, asa branca grande na direita e o Nv. embaixo
// na direita, sobre a asa (sai o brasão dourado do meio e as
// faixas diagonais douradas). Quem não é verificado continua
// com o cartão de jogador de antes. A versão mostrada
// continua v1.0. Só texto: músicas e gemido intactos.
// v213: pedido do dono ("Fácil não meio termo") — o bot da
// busca online que não acha pessoa passa a vir no nível fácil
// no Bronze, na Prata e no Ouro (antes o Ouro caía no
// meio-termo entre fácil e normal, que sai do jogo), normal
// na Platina e difícil no Diamante e no Mestre. E o fácil não
// fica bobo ("nem tão fácil nem tão difícil, não deixa muito
// bobo que fica chato"): o perfil fácil sobe um pouco em
// reação, mira, cadência, movimento e chances, continuando
// claramente abaixo do normal — vale também pro Contra Bot
// no Fácil, que é o mesmo perfil. O texto da busca e o da
// tela de patentes acompanham. A versão mostrada continua
// v1.0. Só texto: músicas e gemido intactos.
// v214: pedido do dono ("Deixa a estrela mesmo", com
// referência) — os pontos ganham estrela amarela cheia e o
// nome por extenso: sai o losango/gema da pílula do lobby e
// o "PTS", entra "★ 1.785 Pontos"; o bloco de progresso do
// Meu Perfil acompanha (estrela + número + Pontos). A versão
// mostrada continua v1.0. Só texto: lógica, músicas e gemido
// intactos; nenhum binário novo.
// v215: dois bugs do dono no Render+Neon — (1) subiu jogando
// até Ouro IV, saiu e ao entrar de novo voltou pra Ouro I;
// (2) no Entrar não entrava, tinha que ir em Criar Conta e
// digitar nome e senha duas vezes. Causa dos dois: o espelho
// Neon sobrescrevia a linha inteira pela cópia com relógio
// maior, então snapshot velho (servidor reiniciado com banco
// velho, instância antiga do deploy, subida que falhou)
// rebaixava pontos/XP/histórico e apagava a senha guardada.
// Correção: fusão segura no espelho (progresso atrás em tudo
// é cópia velha e não rebaixa o mais novo, senha e selo nunca
// somem na fusão, partida resolvida não reativa), restauração
// só da conta danielserra pro Ouro IV com prova de posse
// (histórico provado maior vale, derrotas não são apagadas),
// Entrar direto com nome+senha certos (hash antigo confere,
// conta sem senha conferível mas com posse provada neste
// aparelho define a senha digitada e entra sem repetir) e
// trava neste aparelho: progresso provado da conta aqui não
// é rebaixado por snapshot velho ao reentrar. A versão
// mostrada continua v1.0. Músicas e gemido intactos; nenhum
// binário novo.
// v216: ele fez o deploy da v215 e a conta pública continuou
// Bronze I, Nv. 1, 1.000 pontos, sem verificado. Causa: a
// migração roda no banco local antes da baixa do Neon (no
// Render pegou zero linhas) e a trava de data bloqueava a
// conta resetada mesmo com senha certa/chave salva. Correção
// só no servidor: reparo único pós-pull do Neon (só a linha
// exata danielserra que já existia, janela até 2027-01-04
// 19:16 -03) devolvendo Ouro IV 2.100/verificado/Nv. 7 sem
// apagar derrotas nem trocar a senha, marca de reparo
// espelhada no Neon pra piso aplicar uma vez só, e prova de
// posse de verdade (senha certa ou chave salva validada)
// restaurando sem trava de data — Entrar entra direto, sem
// Criar Conta duas vezes. Abrir o jogo logo depois do deploy
// já aplica o reparo. Cliente, músicas e gemido intactos;
// versão mostrada continua v1.0.
// v217: print do dono no Render (19:49) — perfil salvo
// danielserra, ele tocou ENTRAR, não entrou na conta dele e
// caiu sozinho na aba CRIAR CONTA com o campo virado
// danielserra1234 e aviso de nome igual/quase igual ao do
// ranking. Causa: neste banco só tinha o nome dele no
// ranking, sem a linha da conta; o Entrar respondeu "usuário
// não encontrado", a tela trocou sozinha pra Criar Conta e
// lá a trava anti-imitação sugeriu danielserra1234 pro dono.
// Correção: ENTRAR nunca troca sozinho pra CRIAR CONTA nem
// renomeia perfil salvo neste celular (sugestão de nome só
// em Criar Conta manual, pra nome que não é o salvo aqui);
// com o perfil exato danielserra salvo neste aparelho, o
// Entrar dentro da janela de reparo define a senha digitada
// uma vez (se a senha/linha sumiu na cópia velha) e entra na
// conta exata reparada Ouro IV 2.100/verificado/Nv. 7, sem
// repetir senha. Nome parecido de outra pessoa continua
// recusado/sugerido, sem selo nem pontos do dono. Campo que
// ficou com o nome sugerido (salvo + números) volta pro nome
// salvo no Entrar. Versão mostrada continua v1.0; músicas e
// gemido intactos, nenhum binário novo.
// v220: print do dono às 21:03 — tocou no perfil do amigo
// (Gabriel, Bronze I, Nv. 1) aberto pelo Top Regional e o ID
// dele não aparecia: o Top Regional não mandava o ID do
// jogador pro perfil aberto. Agora o servidor manda o ID
// público de cada jogador da tabela e o perfil de outro
// jogador mostra "ID DO JOGADOR" com copiar, igual ao Meu
// Perfil. Tocar num jogador em Amigos (busca, pedidos e
// lista) também abre o perfil dele com o ID e copiar, e
// voltar retorna pra Amigos. Texto explicativo sem sentido
// da tela Amigos removido a pedido dele: fica só Meu ID,
// copiar, buscar por ID e Adicionar. Pontos/conta intactos,
// versão mostrada continua v1.0, músicas e gemido intactos,
// nenhum binário novo, nenhuma migração nova.
// v221: pedido do dono ("Não era pra eu olha o XP DO
// usuário", print do perfil do Gabriel) — no perfil de
// OUTRO jogador sai a barra azul de XP e o texto
// "0 / 100 XP · Faltam 100 pro Nv. 2": XP é só do dono da
// conta. Fica nome, patente, país, Nv., pontos (com a
// barra dourada e quanto falta pra próxima patente), ID
// com copiar, posição no Top Regional e estatísticas. No
// Meu Perfil próprio o XP continua igual. O servidor
// também parou de mandar o XP de outro jogador no Top
// Regional e nos cartões de Amigos: sai só o Nv. público.
// Versão mostrada
// continua v1.0, músicas e gemido intactos, nenhum
// binário novo, nenhuma migração nova.
// v224: print do Render às 22:03 — ENTRAR danielserra com a
// senha oculta e o erro genérico "O servidor do jogo deu
// erro agora e não consegui terminar", duas tentativas.
// Correção no servidor (tabela/coluna nova ausente no banco
// local standalone e Neon lento não estouram mais a ação:
// autocura do schema local, marcas fail-soft, orçamento de
// tempo na baixa/subida, dono restaura no local na janela
// de hoje e espelha depois, resto recebe server_loading) e
// aqui na tela: server_loading tenta de novo sozinho em
// segundos, mantendo nome e senha. Janela de hoje mantida
// (até 2026-12-28 23:59:59 -03), conta Ouro IV 2.135/ID
// 10000001, versão mostrada continua v1.0, músicas e gemido
// intactos.
const GAME_VERSION = "v1.0";
type Leaderboard = ApiResponse<typeof api, "getLeaderboard">;
// ID do jogador + amigos: cartão público e listas vindas do
// servidor (nome, patente, nível sem XP, selo, foto)
type FriendsData = ApiResponse<typeof api, "getFriends">;
type FriendCard = FriendsData["friends"][number];
type FriendSearch = ApiResponse<typeof api, "searchPlayerById">;
import { menuWallpaperDataUri as menuWallpaper } from "./assets/menu-wallpaper-data";
import { menuHeroDataUri as menuHero } from "./assets/menu-hero-data";
// miniaturas dos cartões de arena embutidas como texto
// (data URI em arena-art.ts): a ferramenta de push pro
// GitHub só aceita arquivo de texto UTF-8, .webp binário
// não sobe — Neon/Ferro-Velho/Apocalipse são as imagens da
// v193 e a Porto Pirata é SVG desenhado em texto (v208)
import {
  arenaApocalipseImg,
  arenaFerroVelhoImg,
  arenaNeonImg,
  arenaPortoPirataImg,
} from "./arena-art";
import {
  Game,
  MATCH_EMOJIS,
  isCharacterId,
  normalizeArenaId,
  playPointsCountSound,
  preloadMatchMusic,
  preloadMenuMusic,
  setMusic,
  setMusicUrls,
  startMenuMusicFromTap,
  unlockAudio,
  type ArenaId,
  type CharacterId,
  type Difficulty,
  type FpsCap,
  type NetEvent,
  type Phase,
  type GraphicsMode,
  type RewardTier,
  type SkinId,
  type WeaponId,
} from "./game";
import {
  CONTROL_BASE_R,
  CONTROL_IDS,
  CONTROL_LABEL,
  CONTROL_SCALE_MAX,
  CONTROL_SCALE_MIN,
  CONTROLS_OPACITY_DEFAULT,
  CONTROLS_OPACITY_MAX,
  CONTROLS_OPACITY_MIN,
  clampControlsOpacity,
  clampSpot,
  defaultControlsLayout,
  loadControlsLayout,
  loadControlsOpacity,
  saveControlsLayout,
  saveControlsOpacity,
  type ControlId,
  type ControlsLayout,
} from "./layout";

type Screen = "menu" | "online" | "bot" | "local";
type MenuView =
  | "home"
  | "sala"
  | "bot"
  | "duo"
  | "local"
  | "online"
  | "ranking"
  | "friends"
  | "profile"
  | "characters"
  | "settings";

// UMA tela só no menu: Personagens. Soldado Bravo, Soldado
// Verde e todas as skins (gatinhos, Panda, Raposa Brava,
// Robô Neon, Ninja Yoru e Rei Dourado) moram na mesma
// grade, ordenados dos liberados/comuns até os lendários, e
// só UM visual fica equipado por vez — nada de "personagem
// equipado" + "skin equipada" ao mesmo tempo. Por dentro a
// perfil continua guardando o par personagem+skin de sempre
// (compatibilidade com o que já tava salvo e com o snapshot
// online): visual comum/animal/Ninja = o desenho no
// personagem com skin Padrão; Rei Dourado = skin Dourada.
// Desbloqueios por patente pra sempre ter uma meta no meio
// do caminho: soldados e gatinhos já vêm liberados, o Panda
// libera no Prata (1.400 ou 3 vitórias no online), a Raposa
// Brava no Ouro (1.725 ou 10 vitórias), o Robô Neon na
// Platina (2.225), o Ninja Yoru no Diamante (2.900) e o Rei
// Dourado no Mestre (3.500). Cada cartão leva o selo de
// raridade (COMUM cinza, RARA ciano, ÉPICA azul brilhante,
// LENDÁRIA dourado; os soldados ficam sem selo). É só tocar
// pra equipar: todos com a mesma vida, arma e escudo, só
// muda o desenho, e o adversário online vê o visual que tu
// equipou.
type VisualId =
  | "soldado"
  | "soldado-verde"
  | "gato-preto"
  | "gata-branca"
  | "panda"
  | "raposa"
  | "robo"
  | "ninja"
  | "dourada";
type VisualRarity = "COMUM" | "RARA" | "ÉPICA" | "LENDÁRIA";
interface Visual {
  id: VisualId;
  name: string;
  short: string;
  // descrição curtinha do cartão (no máximo 2 linhas)
  desc: string;
  // selo de raridade do cartão; null = sem selo (soldados)
  rarity: VisualRarity | null;
  // pontos pra liberar (começo da patente do cadeado);
  // 0 = já vem liberado. Os valores são os `min` de RANKS:
  // Prata 1.400 · Ouro 1.725 · Platina 2.225 ·
  // Diamante 2.900 · Mestre 3.500
  unlockPoints: number;
  unlockRank: string | null;
  // alternativa por vitórias no online (Panda 3, Raposa
  // 10): quem vence bastante libera antes da patente, e
  // vitória não se perde caindo de patente
  unlockWins: number | null;
  preview: CharacterId;
}
const VISUALS: Visual[] = [
  {
    id: "soldado",
    name: "Soldado Bravo",
    short: "Bravo",
    desc: "Capacete camuflado e máscara preta.",
    rarity: null,
    unlockPoints: 0,
    unlockRank: null,
    unlockWins: null,
    preview: "soldado",
  },
  {
    id: "soldado-verde",
    name: "Soldado Verde",
    short: "Verde",
    desc: "Roupa verde inteira, pronto pra mata.",
    rarity: null,
    unlockPoints: 0,
    unlockRank: null,
    unlockWins: null,
    preview: "soldado-verde",
  },
  {
    id: "gato-preto",
    name: "Gatinho Preto",
    short: "Gatinho",
    desc: "Pretinho de olhos amarelos bem bravos.",
    rarity: "COMUM",
    unlockPoints: 0,
    unlockRank: null,
    unlockWins: null,
    preview: "gato-preto",
  },
  {
    id: "gata-branca",
    name: "Gatinha Branca",
    short: "Gatinha",
    desc: "Branquinha de olhos azuis e lacinho rosa.",
    rarity: "COMUM",
    unlockPoints: 0,
    unlockRank: null,
    unlockWins: null,
    preview: "gata-branca",
  },
  {
    id: "panda",
    name: "Panda",
    short: "Panda",
    desc: "Libera no Prata ou com 3 vitórias online.",
    rarity: "COMUM",
    unlockPoints: 1400,
    unlockRank: "Prata",
    unlockWins: 3,
    preview: "panda",
  },
  {
    id: "raposa",
    name: "Raposa Brava",
    short: "Raposa",
    desc: "Libera no Ouro ou com 10 vitórias online.",
    rarity: "COMUM",
    unlockPoints: 1725,
    unlockRank: "Ouro",
    unlockWins: 10,
    preview: "raposa",
  },
  {
    id: "robo",
    name: "Robô Neon",
    short: "Robô",
    desc: "Metal com luzes ciano brilhando.",
    rarity: "RARA",
    unlockPoints: 2225,
    unlockRank: "Platina",
    unlockWins: null,
    preview: "robo",
  },
  {
    id: "ninja",
    name: "Ninja Yoru",
    short: "Ninja",
    desc: "Faixa azul, katana e olhos bem bravos.",
    rarity: "ÉPICA",
    unlockPoints: 2900,
    unlockRank: "Diamante",
    unlockWins: null,
    preview: "ninja",
  },
  {
    id: "dourada",
    name: "Rei Dourado",
    short: "Rei Dourado",
    desc: "Armadura, capa e coroa douradas.",
    rarity: "LENDÁRIA",
    unlockPoints: 3500,
    unlockRank: "Mestre",
    unlockWins: null,
    preview: "dourado",
  },
];
// visuais sorteados pros bots (sem o Ninja e o Rei
// Dourado, que são prêmio de patente alto; o bot mostra os
// outros pra dar vontade de liberar)
const BOT_LOOKS: CharacterId[] = [
  "soldado-verde",
  "gato-preto",
  "gata-branca",
  "panda",
  "raposa",
  "robo",
];

function visualName(id: VisualId): string {
  return VISUALS.find((v) => v.id === id)?.name ?? "Soldado Bravo";
}

// desenho guardado nos ajustes do perfil: soldado, animal ou
// Ninja (o Rei Dourado mora na skin Dourada, não aqui).
// Perfil antiga com o Dourado salvo como personagem cai no
// Soldado Bravo, e o vermelho do X1 Local nunca fica com
// Ninja/Rei Dourado — são prêmio de patente do jogador.
function loadCharacter(which: "character" | "redCharacter"): CharacterId {
  const saved = settings[which];
  if (!isCharacterId(saved) || saved === "dourado") return "soldado";
  if (which === "redCharacter" && saved === "ninja") return "soldado";
  return saved;
}

// desenho que vale na partida a partir do guardado:
// "dourado" só existe como prévia do Rei Dourado; salvo
// como personagem, vira o Soldado Bravo. O Ninja vale como
// ele mesmo (com o Diamante ativo, pelo resolveLoadout).
function drawnCharacter(c: CharacterId): CharacterId {
  return c === "dourado" ? "soldado" : c;
}

// a skin guardada nos ajustes do perfil: só a Dourada do
// Mestre continua aqui — os outros visuais são o desenho do
// personagem. Aura antiga (neon/fogo/gelo/sombria, da lista
// que saiu) cai pra Padrão.
function loadSkin(): SkinId {
  return settings.skin === "dourada" ? "dourada" : "padrao";
}

// o visual já liberou? Vale a patente (pontos) ou, no
// Panda e na Raposa, o número de vitórias no online
function visualUnlocked(v: Visual, points: number, wins: number): boolean {
  return (
    points >= v.unlockPoints ||
    (v.unlockWins !== null && wins >= v.unlockWins)
  );
}
function characterUnlocked(
  c: CharacterId,
  points: number,
  wins: number,
): boolean {
  const v = VISUALS.find((visual) => visual.preview === c);
  return v ? visualUnlocked(v, points, wins) : true;
}

// o visual que vale agora, já resolvendo o perfil antiga e
// os cadeados de patente — um visual só equipado: Panda só
// com 1.400+ (Prata) ou 3 vitórias, Raposa com 1.725+
// (Ouro) ou 10 vitórias, Robô Neon com 2.225+ (Platina),
// Ninja com 2.900+ (Diamante) e Rei Dourado com 3.500+
// (Mestre). Caiu abaixo da patente do visual salvo, volta
// pro Soldado Bravo até subir de novo, sem perder a escolha
// guardada no perfil. Perfil antiga com skin Dourada equipada
// por cima de outro desenho mantém o Rei Dourado enquanto
// estiver no Mestre.
function resolveLoadout(
  character: CharacterId,
  skin: SkinId,
  points: number,
  wins = 0,
): { character: CharacterId; skin: SkinId } {
  const wantsGolden = skin === "dourada" || character === "dourado";
  if (wantsGolden) {
    return points >= 3500
      ? { character: "soldado", skin: "dourada" }
      : { character: "soldado", skin: "padrao" };
  }
  if (!characterUnlocked(character, points, wins)) {
    return { character: "soldado", skin: "padrao" };
  }
  return { character: drawnCharacter(character), skin: "padrao" };
}

interface RoomInfo {
  code: string;
  slot: 0 | 1;
  // arena da 1ª rodada da sala (quem criou escolheu; depois muda a
  // cada rodada, rodando pelas 4); salas salvas antigas não têm
  arena?: ArenaId;
  // veio da busca de partida: os dois já estão dentro, contagem andando
  matched?: boolean;
}

const ARENA_LABEL: Record<ArenaId, string> = {
  classica: "Arena Neon",
  "ferro-velho": "Ferro-Velho",
  "pos-apocalipse": "Pós-Apocalipse",
  "porto-pirata": "Porto Pirata",
};

// o menu muda de cor conforme o mapa escolhido: base tática
// escura fixa, só a cor de destaque, o brilho do fundo e o
// degradê do botão JOGAR trocam com a arena
const ARENA_THEME: Record<
  ArenaId,
  { accent: string; playA: string; playB: string }
> = {
  // degradê do JOGAR um tom mais escuro que o destaque da
  // arena, pro texto branco ficar legível no botão inteiro
  // (o verde claro do Apocalipse lavava o "JOGAR")
  classica: { accent: "#22d3ee", playA: "#0891b2", playB: "#1d4ed8" },
  "ferro-velho": { accent: "#fb923c", playA: "#d97706", playB: "#b91c1c" },
  "pos-apocalipse": { accent: "#a3e635", playA: "#65a30d", playB: "#047857" },
  // Porto Pirata: destaque dourado, JOGAR azul do mar
  "porto-pirata": { accent: "#f5c04e", playA: "#0369a1", playB: "#1e3a8a" },
};

// busca da Ranqueada: procura jogador real por até
// 10 segundos; se não achar ninguém, cai contra a IA no nível
// da patente. Cancelar na busca não perde pontos (a partida
// só é registrada quando entra de verdade)
const RANKED_SEARCH_MS = 10_000;

// Pontos de rank estilo Free Fire, guardados no servidor: jogador
// começa com 1.000 pontos (Bronze I). SÓ a busca online conta
// rank — venceu ganha pontos, perdeu perde (nunca abaixo de
// 1.000), e sair/abandonar a partida da busca no meio (contra
// jogador real ou contra o Bot que caiu da busca, inclusive
// fechando o jogo) perde os pontos de derrota da patente, com
// aviso na confirmação de sair. Treino contra o robô, mesmo
// celular e sala por código são amistosos: não ganham nem
// perdem pontos/patente, nem saindo no meio.
const START_POINTS = 1000;
// partida é primeiro a 4 rodadas (mesmo WIN_SCORE do servidor e
// do game.ts): placar 4 já decidiu — sair/fechar depois disso
// conta o resultado, nunca abandono
const WIN_SCORE = 4;

// conversão dos troféus antigos pra pontos, sem rebaixar ninguém:
// cada limite antigo de patente vira o começo da mesma patente
// nova (0→1.000 Bronze, 2→1.400 Prata, 5→1.725 Ouro,
// 10→2.225 Platina, 20→2.900 Diamante, 35→3.500 Mestre) e o
// meio do caminho interpola dentro da faixa
const OLD_TROPHY_LIMITS: [number, number][] = [
  [0, 1000],
  [2, 1400],
  [5, 1725],
  [10, 2225],
  [20, 2900],
  [35, 3500],
];
function pointsFromOldTrophies(trophies: number): number {
  const t = Math.max(0, Math.floor(trophies));
  for (let i = 0; i < OLD_TROPHY_LIMITS.length - 1; i++) {
    const [t0, p0] = OLD_TROPHY_LIMITS[i] ?? [0, START_POINTS];
    const [t1, p1] = OLD_TROPHY_LIMITS[i + 1] ?? [t0, p0];
    if (t < t1) return Math.floor(p0 + ((t - t0) / (t1 - t0)) * (p1 - p0));
  }
  return 3500 + (t - 35) * 20;
}
// total vindo de qualquer lugar (aparelho, perfil, ranking):
// abaixo de 1.000 só pode ser troféu antigo, então converte;
// pontos de verdade nunca ficam abaixo de 1.000
function normalizePoints(value: number): number {
  if (!Number.isFinite(value)) return START_POINTS;
  const v = Math.floor(value);
  return v >= START_POINTS ? v : pointsFromOldTrophies(v);
}
function loadPoints(): number {
  if (savedGame.points !== null) return normalizePoints(savedGame.points);
  savedGame.points = START_POINTS;
  return START_POINTS;
}
function fmtPoints(points: number): string {
  return Math.floor(points).toLocaleString("pt-BR");
}

// Nível do perfil: sai do XP guardado no servidor (vitória na
// ranqueada +60 de XP, derrota jogada até o fim +25; abandonar
// não rende). XP só sobe — perder ponto derruba a patente, mas
// nunca o nível. Cada nível pede um pouco mais que o anterior:
// do 1 pro 2 são 100 de XP, depois +20 por nível.
function profileLevel(rawXp: number) {
  const xp = Math.max(0, Math.floor(rawXp) || 0);
  let level = 1;
  let floor = 0;
  let need = 100;
  while (xp >= floor + need) {
    floor += need;
    level += 1;
    need = 100 + (level - 1) * 20;
  }
  return { level, xp, into: xp - floor, need, toNext: floor + need - xp };
}
function loadXp(): number {
  if (savedGame.xp !== null) return Math.max(0, Math.floor(savedGame.xp) || 0);
  // primeira abertura com nível do perfil: o servidor converteu
  // os pontos acima dos 1.000 em XP, então estima igual até o
  // primeiro sync trazer o XP de verdade
  return Math.max(0, loadPoints() - START_POINTS);
}

// Histórico do online (Ranqueada BR) pro perfil: vitórias e
// derrotas guardadas no servidor (abandono conta como derrota;
// treino, X1 Local e sala por código não contam). Aqui fica só
// o cache pra mostrar de cara ao abrir — o servidor manda no
// sync e no fim de cada partida. Partidas jogadas = soma.
function loadRecordCount(which: "wins" | "losses"): number {
  const saved = savedGame[which];
  return saved !== null ? Math.max(0, Math.floor(saved) || 0) : 0;
}

// País do perfil: escolhido pelo jogador na tela do perfil
// (padrão Brasil, da Ranqueada BR), salvo no perfil no servidor
// com a bandeira do lado do nome. Mesma lista do servidor
// (COUNTRY_CODES em server/src/actions.ts).
const COUNTRIES: [string, string][] = [
  ["BR", "Brasil"], ["PT", "Portugal"], ["AO", "Angola"],
  ["MZ", "Moçambique"], ["CV", "Cabo Verde"], ["GW", "Guiné-Bissau"],
  ["ST", "São Tomé e Príncipe"], ["TL", "Timor-Leste"],
  ["AR", "Argentina"], ["BO", "Bolívia"], ["CL", "Chile"],
  ["CO", "Colômbia"], ["CR", "Costa Rica"], ["CU", "Cuba"],
  ["DO", "República Dominicana"], ["EC", "Equador"],
  ["SV", "El Salvador"], ["GT", "Guatemala"], ["HN", "Honduras"],
  ["MX", "México"], ["NI", "Nicarágua"], ["PA", "Panamá"],
  ["PY", "Paraguai"], ["PE", "Peru"], ["PR", "Porto Rico"],
  ["UY", "Uruguai"], ["VE", "Venezuela"],
  ["ES", "Espanha"], ["US", "Estados Unidos"], ["CA", "Canadá"],
  ["FR", "França"], ["DE", "Alemanha"], ["IT", "Itália"],
  ["GB", "Reino Unido"], ["IE", "Irlanda"], ["NL", "Holanda"],
  ["BE", "Bélgica"], ["CH", "Suíça"], ["AT", "Áustria"],
  ["SE", "Suécia"], ["NO", "Noruega"], ["DK", "Dinamarca"],
  ["FI", "Finlândia"], ["PL", "Polônia"], ["RU", "Rússia"],
  ["UA", "Ucrânia"], ["TR", "Turquia"],
  ["JP", "Japão"], ["KR", "Coreia do Sul"], ["CN", "China"],
  ["IN", "Índia"], ["AU", "Austrália"], ["NZ", "Nova Zelândia"],
  ["ZA", "África do Sul"], ["NG", "Nigéria"], ["EG", "Egito"],
  ["MA", "Marrocos"], ["DZ", "Argélia"], ["TN", "Tunísia"],
  ["IL", "Israel"], ["AE", "Emirados Árabes"],
  ["SA", "Arábia Saudita"], ["QA", "Catar"], ["KW", "Kuwait"],
];
function countryName(code: string): string {
  return COUNTRIES.find(([c]) => c === code)?.[1] ?? "Brasil";
}
function countryFlag(code: string): string {
  const c = COUNTRIES.some(([x]) => x === code) ? code : "BR";
  return String.fromCodePoint(
    ...[...c].map((ch) => 0x1f1e6 + ch.charCodeAt(0) - 65),
  );
}
function loadCountry(): string {
  const saved = savedGame.country ?? "";
  return COUNTRIES.some(([c]) => c === saved) ? saved : "BR";
}

// Patentes e divisões estilo Free Fire (mesmos limites no
// servidor, que monta o ranking global):
// Bronze I–III 1.000–1.399 (III a partir de 1.300) ·
// Prata I–III 1.400–1.724 · Ouro I–IV 1.725–2.224 ·
// Platina I–V 2.225–2.899 · Diamante I–V 2.900–3.499 ·
// Mestre 3.500+.
// Ganho/perda por partida: nas patentes baixas ganha muito e
// perde pouco (sobe em poucas partidas, sem ficar chato); nas
// altas aperta — vitória vale menos e derrota custa mais.
const RANKS = [
  {
    name: "Bronze", emoji: "🥉", color: "#e8a06a", ink: "#9a4a12", min: 1000, win: 100, loss: 10,
    divisions: [{ label: "I", min: 1000 }, { label: "II", min: 1150 }, { label: "III", min: 1300 }],
  },
  {
    name: "Prata", emoji: "🥈", color: "#d7dee8", ink: "#4b5f78", min: 1400, win: 85, loss: 15,
    divisions: [{ label: "I", min: 1400 }, { label: "II", min: 1508 }, { label: "III", min: 1616 }],
  },
  {
    name: "Ouro", emoji: "🥇", color: "#facc15", ink: "#8a5a00", min: 1725, win: 70, loss: 20,
    divisions: [
      { label: "I", min: 1725 }, { label: "II", min: 1850 },
      { label: "III", min: 1975 }, { label: "IV", min: 2100 },
    ],
  },
  {
    name: "Platina", emoji: "💠", color: "#5eead4", ink: "#0b6e63", min: 2225, win: 45, loss: 25,
    divisions: [
      { label: "I", min: 2225 }, { label: "II", min: 2360 }, { label: "III", min: 2495 },
      { label: "IV", min: 2630 }, { label: "V", min: 2765 },
    ],
  },
  {
    name: "Diamante", emoji: "💎", color: "#7dd3fc", ink: "#026aa2", min: 2900, win: 30, loss: 25,
    divisions: [
      { label: "I", min: 2900 }, { label: "II", min: 3020 }, { label: "III", min: 3140 },
      { label: "IV", min: 3260 }, { label: "V", min: 3380 },
    ],
  },
  {
    name: "Mestre", emoji: "👑", color: "#c084fc", ink: "#7e22ce", min: 3500, win: 20, loss: 25,
    divisions: [{ label: "", min: 3500 }],
  },
] as const;

// dificuldade do bot quando a busca online não acha pessoa e cai
// contra ele, conforme a patente do jogador: Bronze, Prata e
// Ouro no fácil de verdade (pedido do dono: "Fácil não meio
// termo"), Platina no normal, Diamante e Mestre no difícil. No
// fácil a movimentação dele é ruim (lento e previsível), mas o
// tiro dá dano de verdade e mata quem ficar exposto — sem
// enfraquecimento escondido por cima do nível (robotSkill 1).
function fallbackBotDifficulty(points: number): Difficulty {
  const rank = rankOf(points).name;
  if (rank === "Bronze" || rank === "Prata" || rank === "Ouro") return "facil";
  return rank === "Diamante" || rank === "Mestre" ? "dificil" : "normal";
}

// nome do adversário IA da partida: cada partida ele entra com
// um nome brasileiro de jogador, sem "BOT" no nome — apelido
// tipo "rico" ou "biel07". Aparece na barrinha, no anúncio do
// round e na tela final. Nunca repete o nome da partida
// anterior nem usa nome de perfil.
const BOT_NICKNAMES = [
  "rico", "biel", "duda", "gabi", "leozin", "luan", "rafa", "vini",
  "caio", "gui", "bruno", "diego", "igor", "kaio", "davi", "murilo",
  "renan", "cleiton", "felipe", "lucas", "pedro", "joao", "arthur",
  "miguel", "samuel", "caique", "thiago", "gabriel", "matheus",
  "gustavo", "eduardo", "fernando", "rodrigo", "andre", "marcos",
  "paulo", "carlos", "jose", "antonio", "francisco", "raimundo",
  "sebastiao", "jorge", "luiz", "ricardo", "fabio", "alexandre",
  "marcelo", "daniel", "rafael", "vinicius", "leonardo", "guilherme",
  "caue", "enzo", "bernardo", "lorenzo", "isaac", "benjamin",
  "rico07", "biel07", "rafa10", "vini07", "leozinho", "rafinha",
  "vinizin", "guizin", "bruninho", "dudinha", "gabizinha",
  "thiaguinho", "matheuzin", "gustavinho", "pedrinho", "luquinhas",
] as const;
let lastBotName = "";
function randomBotName(): string {
  for (let attempt = 0; attempt < 12; attempt++) {
    const name =
      BOT_NICKNAMES[Math.floor(Math.random() * BOT_NICKNAMES.length)] ??
      "rico";
    if (name !== lastBotName) {
      lastBotName = name;
      return name;
    }
  }
  lastBotName = "rico";
  return "rico";
}

function rankOf(rawPoints: number) {
  const points = normalizePoints(rawPoints);
  let idx = 0;
  for (let i = 0; i < RANKS.length; i++) {
    if (points >= (RANKS[i]?.min ?? START_POINTS)) idx = i;
  }
  const rank = RANKS[idx] ?? RANKS[0];
  let divIdx = 0;
  for (let i = 0; i < rank.divisions.length; i++) {
    if (points >= (rank.divisions[i]?.min ?? rank.min)) divIdx = i;
  }
  const division = rank.divisions[divIdx] ?? rank.divisions[0];
  const nextRank = RANKS[idx + 1] ?? null;
  const nextDivision = rank.divisions[divIdx + 1] ?? null;
  // próximo degrau: a próxima divisão, ou a próxima patente
  const nextLabel = nextDivision
    ? `${rank.name} ${nextDivision.label}`
    : nextRank
      ? `${nextRank.name}${nextRank.divisions[0]?.label ? ` ${nextRank.divisions[0].label}` : ""}`
      : null;
  const nextMin = nextDivision?.min ?? nextRank?.min ?? null;
  // degrau global (divisões de todas as patentes em ordem), pra
  // saber se subiu/caiu de divisão ou de patente
  const level =
    RANKS.slice(0, idx).reduce((sum, r) => sum + r.divisions.length, 0) + divIdx;
  return {
    ...rank,
    points,
    division: division?.label ?? "",
    label: division?.label ? `${rank.name} ${division.label}` : rank.name,
    divisionMin: division?.min ?? rank.min,
    next: nextRank,
    nextLabel,
    nextMin,
    toNext: nextMin !== null ? nextMin - points : 0,
    level,
    tier: idx,
    divIdx,
  };
}

// prêmio de patente visível na partida: Diamante (2.900+) ganha
// arma azul brilhante; Mestre (3.500+) ganha personagem bem
// dourado e brilhando forte, com halo dourado, coroa + arma
// dourada e também o banner vermelho de fogo do Mestre — pra
// todo mundo, sem exceção. Vale enquanto estiver
// na patente ou acima — caiu abaixo, o prêmio some até subir
// de novo.
function rewardForPoints(points: number): RewardTier {
  const total = normalizePoints(points);
  return total >= 3500 ? 2 : total >= 2900 ? 1 : 0;
}

const RANK_REWARDS: Record<string, { icon: string; title: string; desc: string }> = {
  Prata: {
    icon: "🐼",
    title: "Prêmio Prata: Panda",
    desc: "Tu libera o Panda pra equipar em Personagens, no menu — ou antes, vencendo 3 partidas na Ranqueada.",
  },
  Ouro: {
    icon: "🦊",
    title: "Prêmio Ouro: Raposa Brava",
    desc: "Tu libera a Raposa Brava pra equipar em Personagens, no menu — ou antes, vencendo 10 partidas na Ranqueada.",
  },
  Platina: {
    icon: "🤖",
    title: "Prêmio Platina: Robô Neon",
    desc: "Tu libera o Robô Neon pra equipar em Personagens, no menu — combina com a Arena Neon!",
  },
  Diamante: {
    icon: "💎",
    title: "Prêmio Diamante: Ninja Yoru + arma azul brilhante",
    desc: "Tu libera o Ninja Yoru pra equipar em Personagens, e tua arma e teus tiros ficam azuis brilhando na partida.",
  },
  Mestre: {
    icon: "👑",
    title: "Prêmio Mestre: Rei Dourado + banner vermelho",
    desc: "Tu libera o Rei Dourado pra equipar em Personagens: teu personagem fica bem dourado e brilhando forte, com halo dourado ao redor, coroa e arma dourada na partida — e teu banner vira o banner vermelho de fogo do Mestre, no menu, no Top Regional e na tela final. É o prêmio máximo do jogo.",
  },
};

// Emblemas das patentes em estilo estandarte, igual à
// referência que o dono mandou (desenho próprio do Bravo
// Strike, sem copiar o asset de outro jogo): cada patente é
// uma bandeirinha pendurada numa barrinha — Bronze é a placa
// marrom retangular com faixa diagonal branca, Prata é o
// estandarte prateado com divisas pra baixo, Ouro dourado com
// losango branco no centro marrom, Platina lilás e Diamante
// roxo/magenta com estrela branca (Diamante com pontinhas de
// coroa em cima) e Mestre é o brasão angular vermelho/preto
// com a águia branca de asas abertas.
const RANK_PALETTES = {
  Bronze: { light: "#ffd9b0", main: "#e08a4c", dark: "#8a4b1f", deep: "#3a2110", accent: "#fff1e0" },
  Prata: { light: "#ffffff", main: "#c3cedd", dark: "#7c8aa0", deep: "#232c3d", accent: "#eef4ff" },
  Ouro: { light: "#fff3b0", main: "#f5c518", dark: "#b8860b", deep: "#3d2c04", accent: "#fffbe6" },
  Platina: { light: "#ccfff5", main: "#2dd4bf", dark: "#0f766e", deep: "#042f2b", accent: "#ecfffb" },
  Diamante: { light: "#e0f7ff", main: "#38bdf8", dark: "#0369a1", deep: "#082f49", accent: "#ffffff" },
  Mestre: { light: "#f3e8ff", main: "#a855f7", dark: "#6d28d9", deep: "#2e1065", accent: "#facc15" },
} as const;

type RankName = keyof typeof RANK_PALETTES;

// cores próprias de cada emblema (a cor da fita do banner
// continua sendo a de RANK_PALETTES/BANNER_PALETTES)
const EMBLEM_COLORS: Record<
  RankName,
  { light: string; main: string; dark: string; panel: string; symbol: string }
> = {
  Bronze: { light: "#c97b3f", main: "#9a5526", dark: "#5f3413", panel: "#7c421c", symbol: "#ffffff" },
  Prata: { light: "#ffffff", main: "#c9d4e2", dark: "#64748f", panel: "#aebfd2", symbol: "#ffffff" },
  Ouro: { light: "#ffd34d", main: "#f59e0b", dark: "#b45309", panel: "#5b3413", symbol: "#ffffff" },
  Platina: { light: "#ddd6fe", main: "#a78bfa", dark: "#6d28d9", panel: "#4a2c14", symbol: "#ffffff" },
  Diamante: { light: "#f0abfc", main: "#c026d3", dark: "#701a75", panel: "#4a044e", symbol: "#ffffff" },
  Mestre: { light: "#fb923c", main: "#dc2626", dark: "#450a0a", panel: "#1c0a0a", symbol: "#ffffff" },
};

function RankEmblem({
  name,
  className = "",
  pips = 0,
}: {
  name: string;
  className?: string;
  pips?: number;
}) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const rankName = (name in RANK_PALETTES ? name : "Bronze") as RankName;
  const col = EMBLEM_COLORS[rankName];
  const tier = RANKS.findIndex((r) => r.name === rankName);
  const bodyId = `re-body-${uid}`;
  const star = (cx: number, cy: number, r: number) => {
    const pts: string[] = [];
    for (let i = 0; i < 10; i++) {
      const rad = i % 2 === 0 ? r : r * 0.45;
      const ang = (Math.PI / 5) * i - Math.PI / 2;
      pts.push(`${(cx + rad * Math.cos(ang)).toFixed(1)},${(cy + rad * Math.sin(ang)).toFixed(1)}`);
    }
    return pts.join(" ");
  };
  const sparkle = (cx: number, cy: number, r: number) =>
    `M${cx} ${cy - r} L${cx + r * 0.28} ${cy - r * 0.28} L${cx + r} ${cy} L${cx + r * 0.28} ${cy + r * 0.28} L${cx} ${cy + r} L${cx - r * 0.28} ${cy + r * 0.28} L${cx - r} ${cy} L${cx - r * 0.28} ${cy - r * 0.28} Z`;
  // estandarte pontudo (Prata a Diamante): barrinha em cima,
  // corpo com dobra escura nas laterais e painel no centro
  const pennant = (
    <>
      <rect x="9" y="5" width="46" height="6" rx="2" fill={col.dark} />
      <rect x="9" y="5" width="46" height="2.4" rx="1.2" fill={col.light} opacity="0.8" />
      <path
        d="M13 11 H51 V40 L32 59 L13 40 Z"
        fill={`url(#${bodyId})`}
        stroke={col.dark}
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path d="M13 11 H19 V44 L13 40 Z" fill={col.dark} opacity="0.55" />
      <path d="M51 11 H45 V44 L51 40 Z" fill={col.dark} opacity="0.55" />
      <path d="M20 14 H44 V38.5 L32 52 L20 38.5 Z" fill={col.panel} />
    </>
  );
  return (
    <span className={`rank-emblem ${className}`} aria-hidden="true">
      <svg viewBox="0 0 64 64" focusable="false">
        <defs>
          <linearGradient id={bodyId} x1="0" y1="0" x2="0.5" y2="1">
            <stop offset="0%" stopColor={col.light} />
            <stop offset="45%" stopColor={col.main} />
            <stop offset="100%" stopColor={col.dark} />
          </linearGradient>
        </defs>
        {tier === 0 && (
          <g strokeLinejoin="round">
            {/* placa marrom retangular com colunas laterais */}
            <rect x="12" y="6" width="40" height="52" fill={`url(#${bodyId})`} stroke={col.dark} strokeWidth="1.8" />
            <rect x="12" y="6" width="7" height="52" fill={col.dark} opacity="0.65" />
            <rect x="45" y="6" width="7" height="52" fill={col.dark} opacity="0.65" />
            <rect x="19" y="6" width="26" height="52" fill={col.panel} opacity="0.55" />
            {/* faixa diagonal branca subindo */}
            <polygon points="21,44 43,27 43,36 21,53" fill={col.symbol} />
            {/* rebites vermelhos nos cantos de cima */}
            <rect x="14" y="9" width="4" height="4" fill="#b91c1c" />
            <rect x="46" y="9" width="4" height="4" fill="#b91c1c" />
          </g>
        )}
        {tier >= 1 && tier <= 4 && pennant}
        {tier === 1 && (
          <g fill="none" strokeLinecap="round" strokeLinejoin="round">
            {/* divisas prateadas apontando pra baixo */}
            <polyline points="23,24 32,32 41,24" stroke={col.symbol} strokeWidth="6" />
            <polyline points="23,35 32,43 41,35" stroke="#2f3d55" strokeWidth="6" />
          </g>
        )}
        {tier === 2 && (
          <g>
            {/* losango branco no centro marrom */}
            <polygon points="32,22 41,32 32,42 23,32" fill={col.symbol} stroke={col.dark} strokeWidth="1.2" strokeLinejoin="round" />
            <circle cx="15" cy="8" r="1.6" fill={col.light} />
            <circle cx="49" cy="8" r="1.6" fill={col.light} />
          </g>
        )}
        {tier === 3 && (
          <polygon points={star(32, 30, 10.5)} fill={col.symbol} stroke={col.dark} strokeWidth="1.2" strokeLinejoin="round" />
        )}
        {tier === 4 && (
          <g strokeLinejoin="round">
            {/* pontinhas de coroa em cima do estandarte */}
            <polygon points="18,6 22,0.5 26,6 30,0.5 34,6 38,0.5 42,6 46,0.5 46,7 18,7" fill={col.light} stroke={col.dark} strokeWidth="1" />
            <polygon points={star(32, 30, 10.5)} fill={col.symbol} stroke={col.dark} strokeWidth="1.2" />
            <path d={sparkle(48, 18, 3.6)} fill="#ffffff" />
            <path d={sparkle(15, 30, 2.8)} fill="#ffffff" opacity="0.9" />
          </g>
        )}
        {tier >= 5 && (
          <g strokeLinejoin="round">
            {/* brasão angular vermelho/preto */}
            <path
              d="M32 4 L55 12 L50 36 L32 60 L14 36 L9 12 Z"
              fill={col.panel}
              stroke={col.dark}
              strokeWidth="1.8"
            />
            <path d="M32 4 L55 12 L50 36 L32 60 Z" fill={`url(#${bodyId})`} opacity="0.9" />
            <path d="M14 36 L9 12 L32 4 L32 60 Z" fill={col.main} opacity="0.55" />
            {/* águia branca de asas abertas (desenho próprio) */}
            <g fill={col.symbol}>
              <polygon points="30,27 10,15 15,29 24,33" />
              <polygon points="34,27 54,15 49,29 40,33" />
              <polygon points="32,22 37,32 34.5,45 32,41 29.5,45 27,32" />
              <polygon points="27,45 32,41 37,45 35,51 32,48.5 29,51" />
            </g>
            <circle cx="32" cy="19" r="3.4" fill={col.symbol} />
            <polygon points="35,18 39,20 35,22" fill="#facc15" />
          </g>
        )}
        {/* pontinhos da divisão (I, II, III…) embaixo do símbolo */}
        {pips > 0 && (
          <g fill="#ffffff" stroke="rgba(0,0,0,0.45)" strokeWidth="0.6">
            {Array.from({ length: pips }, (_, i) => (
              <circle key={i} cx={32 + (i - (pips - 1) / 2) * 7} cy="50" r="2" />
            ))}
          </g>
        )}
      </svg>
    </span>
  );
}

// Banner da patente no estilo que o dono mandou: retângulo
// escuro esverdeado com caixinha emoldurada à esquerda (o
// selinho V de quem é verificado, ou o emblema da patente), o nome
// no meio e o nível do perfil (Nv.) embaixo à direita, com
// patente e pontos direto no banner, sem caixinha escura nem
// asa cinza atrás dos pontos (pedido do dono 2026-12-27:
// "Tira esse negócio escuro ai").
// Diamante mantém a gema brilhando; Mestre ganha o banner
// vermelho de fogo (prêmio do Mestre, no estilo da imagem que
// o dono mandou, desenhado em vetor pra ficar nítido em HD)
// com a coroa dourada e escrito "T1 Mestre".
// Aparece no Top Regional (teu banner e cada jogador da
// tabela, esse mini), na escada de patentes e na tela final
// da ranqueada; o topo do menu e a tela de perfil usam o
// banner angelical (ProfileBanner). Vale a
// patente atual: subiu, o banner troca; caiu, volta pro de
// baixo.
const BANNER_PALETTES: Record<
  RankName,
  { light: string; main: string; dark: string; deep: string; accent: string }
> = {
  ...RANK_PALETTES,
  // Mestre: banner vermelho de fogo (prêmio do Mestre)
  Mestre: { light: "#ffe4b5", main: "#dc2626", dark: "#7f1d1d", deep: "#450a0a", accent: "#fbbf24" },
};

function RankBanner({
  points,
  name,
  verified = false,
  level,
  size = "lg",
  showPoints = true,
}: {
  points: number;
  name?: string;
  verified?: boolean;
  // nível do perfil, mostrado como "Nv. X" no canto do banner
  level?: number;
  size?: "lg" | "sm";
  showPoints?: boolean;
}) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const rank = rankOf(points);
  const pal = BANNER_PALETTES[rank.name as RankName] ?? BANNER_PALETTES.Bronze;
  // no banner de Mestre vai escrito "T1 Mestre"
  const bannerLabel = rank.tier === 5 ? "T1 Mestre" : rank.label;
  const sparkle = (cx: number, cy: number, r: number) =>
    `M${cx} ${cy - r} L${cx + r * 0.28} ${cy - r * 0.28} L${cx + r} ${cy} L${cx + r * 0.28} ${cy + r * 0.28} L${cx} ${cy + r} L${cx - r * 0.28} ${cy + r * 0.28} L${cx - r} ${cy} L${cx - r * 0.28} ${cy - r * 0.28} Z`;
  return (
    <span
      className={`rank-banner ${size} tier-${rank.tier}`}
      style={
        {
          "--rb-light": pal.light,
          "--rb-main": pal.main,
          "--rb-dark": pal.dark,
          "--rb-deep": pal.deep,
          "--rb-accent": pal.accent,
        } as CSSProperties
      }
      role="img"
      aria-label={`${rank.tier === 5 ? "Banner vermelho de fogo" : "Banner"} de ${bannerLabel}${name ? ` de ${name}` : ""}: patente ${rank.label}, ${fmtPoints(points)} pontos${level ? `, nível do perfil ${level}` : ""}`}
    >
      {size === "lg" ? (
        <>
          {rank.tier === 5 && (
            /* banner vermelho de fogo do Mestre: chamas, raios e
               brasas desenhados em vetor (nítido em HD), no
               estilo da imagem que o dono mandou */
            <svg
              className="rank-banner-flames"
              viewBox="0 0 360 64"
              preserveAspectRatio="xMidYMid slice"
              aria-hidden="true"
              focusable="false"
            >
              <defs>
                <linearGradient id={`rb-fire-${uid}`} x1="0" y1="1" x2="0" y2="0">
                  <stop offset="0%" stopColor="#7f1d1d" />
                  <stop offset="45%" stopColor="#dc2626" />
                  <stop offset="78%" stopColor="#f97316" />
                  <stop offset="100%" stopColor="#fde68a" />
                </linearGradient>
                <linearGradient id={`rb-fire-core-${uid}`} x1="0" y1="1" x2="0" y2="0">
                  <stop offset="0%" stopColor="#ea580c" />
                  <stop offset="60%" stopColor="#facc15" />
                  <stop offset="100%" stopColor="#fff7cc" />
                </linearGradient>
              </defs>
              {/* clarão do fogo atrás da coroa */}
              <ellipse cx="272" cy="66" rx="128" ry="48" fill="#f97316" opacity="0.32" />
              <ellipse cx="30" cy="66" rx="80" ry="40" fill="#ea580c" opacity="0.26" />
              {/* raios de luz cortando o fundo vermelho */}
              <g fill="#fbbf24" opacity="0.3">
                <polygon points="196,64 268,0 292,0 232,64" />
                <polygon points="262,64 330,0 344,0 288,64" />
                <polygon points="120,64 178,0 190,0 142,64" />
              </g>
              {/* línguas de fogo subindo da base */}
              <g fill={`url(#rb-fire-${uid})`}>
                <path d="M-6 64 C2 44 0 30 12 14 C14 28 22 34 24 46 C28 34 26 22 34 10 C38 26 46 34 46 64 Z" opacity="0.9" />
                <path d="M52 64 C58 48 56 36 66 24 C68 36 76 42 78 52 C82 42 82 32 90 24 C92 38 98 44 98 64 Z" opacity="0.75" />
                <path d="M238 64 C246 40 242 24 258 6 C260 22 270 30 272 44 C278 30 276 16 286 4 C290 22 300 32 300 64 Z" opacity="0.95" />
                <path d="M296 64 C302 46 300 32 312 18 C314 30 322 38 324 48 C328 38 328 26 336 16 C340 32 348 40 348 64 Z" opacity="0.9" />
                <path d="M338 64 C344 50 344 38 354 28 C356 40 362 46 364 54 L366 64 Z" opacity="0.85" />
                <path d="M150 64 C156 52 156 42 164 34 C166 44 172 48 174 56 C178 48 180 40 186 34 C188 46 192 52 192 64 Z" opacity="0.55" />
                <path d="M196 64 C202 46 200 32 212 18 C214 32 222 40 224 50 C228 40 228 28 236 20 C238 36 244 44 244 64 Z" opacity="0.8" />
              </g>
              {/* miolo claro das chamas */}
              <g fill={`url(#rb-fire-core-${uid})`}>
                <path d="M252 64 C257 50 256 40 264 30 C266 40 271 46 272 54 C275 46 276 38 281 32 C283 44 287 50 287 64 Z" opacity="0.95" />
                <path d="M8 64 C12 52 12 42 19 34 C20 43 24 48 25 55 C28 48 29 41 33 36 C34 46 37 52 37 64 Z" opacity="0.9" />
                <path d="M308 64 C312 53 312 44 318 37 C319 45 323 50 324 56 C327 50 328 44 332 40 C333 49 336 54 336 64 Z" opacity="0.9" />
              </g>
              {/* brasas subindo */}
              <g fill="#fde68a">
                <circle cx="104" cy="18" r="1.8" opacity="0.9" />
                <circle cx="132" cy="30" r="1.3" opacity="0.7" />
                <circle cx="214" cy="14" r="1.6" opacity="0.85" />
                <circle cx="228" cy="34" r="1.2" opacity="0.65" />
                <circle cx="320" cy="10" r="1.7" opacity="0.9" />
                <circle cx="44" cy="8" r="1.4" opacity="0.8" />
                <circle cx="180" cy="20" r="1.2" opacity="0.6" />
              </g>
            </svg>
          )}
          {/* caixinha emoldurada: selinho V do verificado (sem
              asa), ou o emblema da patente de quem não é
              verificado */}
          <span className="rank-banner-box">
            {verified ? (
              <VerifiedBadge />
            ) : (
              <RankEmblem name={rank.name} pips={rank.divIdx + 1} />
            )}
          </span>
        </>
      ) : (
        <RankEmblem name={rank.name} className="sm" />
      )}
      <span className="rank-banner-text">
        {size === "lg" && name ? (
          <>
            <b className="rank-banner-name">
              <span className="rank-banner-name-text">{name}</span>
            </b>
            <small className="rank-banner-rank">
              {bannerLabel.toUpperCase()}
              {verified ? " · VERIFICADO" : ""}
            </small>
          </>
        ) : (
          <b className="rank-banner-rank-only">{bannerLabel}</b>
        )}
      </span>
      {size === "lg" && rank.tier === 4 && (
        <svg className="rank-banner-gem" viewBox="0 0 72 64" aria-hidden="true" focusable="false">
          <defs>
            <linearGradient id={`rb-gem-top-${uid}`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#ffffff" />
              <stop offset="55%" stopColor="#bae6fd" />
              <stop offset="100%" stopColor="#38bdf8" />
            </linearGradient>
            <linearGradient id={`rb-gem-body-${uid}`} x1="0" y1="0" x2="0.7" y2="1">
              <stop offset="0%" stopColor="#7dd3fc" />
              <stop offset="55%" stopColor="#0284c7" />
              <stop offset="100%" stopColor="#0c4a6e" />
            </linearGradient>
          </defs>
          {/* lascas de gelo atrás da gema */}
          <polygon points="6,52 16,30 22,52" fill="#bae6fd" opacity="0.55" />
          <polygon points="50,52 58,26 66,52" fill="#e0f7ff" opacity="0.5" />
          <polygon points="14,56 24,40 30,56" fill="#7dd3fc" opacity="0.45" />
          {/* gema lapidada grande */}
          <g strokeLinejoin="round">
            <polygon points="20,10 52,10 64,26 36,58 8,26" fill={`url(#rb-gem-body-${uid})`} stroke="#e0f7ff" strokeWidth="2" />
            <polygon points="20,10 52,10 58,26 14,26" fill={`url(#rb-gem-top-${uid})`} />
            <polygon points="14,26 36,58 26,26" fill="#38bdf8" opacity="0.65" />
            <polygon points="58,26 36,58 46,26" fill="#0369a1" opacity="0.7" />
            <polyline points="8,26 64,26" fill="none" stroke="#ffffff" strokeWidth="1.8" />
            <polyline points="20,10 26,26 36,58 46,26 52,10" fill="none" stroke="#ffffff" strokeOpacity="0.85" strokeWidth="1.4" />
            <polyline points="26,26 36,10 46,26" fill="none" stroke="#ffffff" strokeOpacity="0.7" strokeWidth="1.2" />
          </g>
          <path className="rb-twinkle" d={sparkle(62, 10, 6)} fill="#ffffff" />
          <path className="rb-twinkle late" d={sparkle(10, 16, 4.6)} fill="#e0f7ff" />
          <path className="rb-twinkle later" d={sparkle(56, 44, 4)} fill="#ffffff" />
        </svg>
      )}
      {size === "lg" && rank.tier === 5 && (
        <svg className="rank-banner-crown" viewBox="0 0 72 64" aria-hidden="true" focusable="false">
          <defs>
            <linearGradient id={`rb-crown-gold-${uid}`} x1="0" y1="0" x2="0.6" y2="1">
              <stop offset="0%" stopColor="#fff3b0" />
              <stop offset="50%" stopColor="#f5c518" />
              <stop offset="100%" stopColor="#b8860b" />
            </linearGradient>
          </defs>
          <g strokeLinejoin="round">
            <polygon
              points="10,46 14,16 28,32 36,10 44,32 58,16 62,46"
              fill={`url(#rb-crown-gold-${uid})`}
              stroke="#92400e"
              strokeWidth="2"
            />
            <rect x="10" y="46" width="52" height="9" rx="3" fill={`url(#rb-crown-gold-${uid})`} stroke="#92400e" strokeWidth="2" />
          </g>
          <circle cx="14" cy="13" r="4" fill="#fde68a" stroke="#b8860b" strokeWidth="1.4" />
          <circle cx="36" cy="7" r="4.6" fill="#fde68a" stroke="#b8860b" strokeWidth="1.4" />
          <circle cx="58" cy="13" r="4" fill="#fde68a" stroke="#b8860b" strokeWidth="1.4" />
          <polygon points="36,34 41,41 36,48 31,41" fill="#38bdf8" stroke="#e0f7ff" strokeWidth="1.2" strokeLinejoin="round" />
          <circle cx="21" cy="42" r="3" fill="#fb4d6d" stroke="#fff1f2" strokeWidth="1" />
          <circle cx="51" cy="42" r="3" fill="#a855f7" stroke="#f3e8ff" strokeWidth="1" />
          <path className="rb-twinkle" d={sparkle(64, 30, 5)} fill="#ffffff" />
          <path className="rb-twinkle late" d={sparkle(7, 26, 4)} fill="#fff3b0" />
        </svg>
      )}
      {size === "lg" && (showPoints || level) && (
        <span className={`rank-banner-side${showPoints ? "" : " level-only"}`}>
          {showPoints && (
            <span className="rank-banner-points">⭐ {fmtPoints(points)}</span>
          )}
          {level ? <span className="rank-banner-level">Nv. {level}</span> : null}
        </span>
      )}
    </span>
  );
}

// nome digitado sem sinal de "verificado" (✓ ✔ ☑ ✅): selo de
// verdade só vem do perfil verificado, provada pelo servidor
function cleanTypedName(raw: string): string {
  return raw
    .replace(/[\u2713\u2714\u2611\u2705\ufe0f]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

// Entrar no perfil pelo link público: a rede do celular falha
// no meio (ou o servidor demora e a resposta se perde) e antes
// isso virava só "sem conexão", mesmo com a internet boa — o
// amigo do dono ficou sem conseguir entrar assim. Agora a
// chamada tenta de novo sozinha algumas vezes quando a falha
// é passageira (sem resposta, erro do servidor, espera pedida
// pelo servidor). Entrar de novo com o mesmo nome continua o
// mesmo perfil, então repetir nunca cria perfil duplicado.
// Erro de campo (4xx) não repete: repetir não muda o nome.
async function callProfileActionWithRetry<T>(
  call: () => Promise<T>,
): Promise<T> {
  let lastError: unknown = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return await call();
    } catch (err) {
      lastError = err;
      const retryable =
        !(err instanceof SpaceActionError) ||
        err.status >= 500 ||
        err.status === 408 ||
        err.status === 429;
      if (!retryable || attempt === 2) throw err;
      const waitMs =
        err instanceof SpaceActionError && err.retryAfterMs
          ? Math.min(err.retryAfterMs, 3000)
          : 700 * (attempt + 1);
      await new Promise((resolve) => setTimeout(resolve, waitMs));
    }
  }
  throw lastError;
}

// v224 (print do Render às 22:03: ENTRAR e o erro genérico
// de servidor): quando o servidor responde server_loading
// (contas ainda baixando do banco durável, Neon lento), a
// tela tenta de novo SOZINHA algumas vezes em segundos,
// mantendo nome e senha digitados — o jogador não precisa
// tocar de novo nem repetir nada. Só depois das tentativas
// é que o aviso de esperar aparece.
async function callProfileActionWithLoadingRetry<
  T extends { errorCode?: string | null },
>(call: () => Promise<T>): Promise<T> {
  let res = await callProfileActionWithRetry(call);
  for (
    let attempt = 0;
    res.errorCode === "server_loading" && attempt < 4;
    attempt++
  ) {
    await new Promise((resolve) =>
      setTimeout(resolve, 1500 * (attempt + 1)),
    );
    res = await callProfileActionWithRetry(call);
  }
  return res;
}

// Mensagem honesta quando entrar no perfil falha de verdade:
// campo recusado mostra o motivo do campo, servidor que
// respondeu com erro não é culpa da internet do jogador, e só
// falta de resposta vira aviso de conexão.
function profileActionErrorMessage(err: unknown): string {
  if (err instanceof SpaceActionError) {
    const issueMessages = err.issues
      .map((issue) => issue.message)
      .filter((message) => message.trim().length > 0);
    if (issueMessages.length > 0) return issueMessages.join(" ");
    if (err.status === 401 || err.status === 403) {
      return "O servidor não deixou agora — não é tua internet. Fecha o jogo, abre o link de novo e tenta outra vez. Se continuar assim, avisa quem te mandou o jogo!";
    }
    if (err.status >= 500 || err.status === 408 || err.status === 429) {
      return "O servidor do jogo deu erro agora e não consegui terminar. Espera uns segundinhos e toca de novo — teu perfil continua guardado no servidor.";
    }
    if (err.message.trim().length > 0) return err.message;
  }
  return "Sem conexão com o servidor. Confere a internet e tenta de novo!";
}

// nome do jogador no ranking global, guardado no servidor; sem nome ele
// ainda não entrou no ranking
function loadPlayerName(): string {
  return savedGame.playerName ?? loadSavedPlayerName();
}

// título da tela final (v171): banner escuro/metálico próprio
// do Rush Strike, dourado/azul neon com troféu na vitória e
// vermelho escuro com escudo rachado na derrota — sem a pílula
// do Nv. embaixo (o nível continua no banner do menu e no
// perfil) e nada de "<nome> VENCEU!"; quem venceu aparece na
// linha do placar final, logo abaixo do banner
function EndResult({ won }: { won: boolean }) {
  return (
    <div className={`end-result ${won ? "win" : "lose"}`}>
      <span className="end-result-icon" aria-hidden="true">
        {won ? (
          <svg viewBox="0 0 64 64" focusable="false">
            <path
              d="M18 8h28v10c0 10-6 17-14 17S18 28 18 18V8Z"
              fill="currentColor"
            />
            <path
              d="M18 13H9c0 10 5 16 13 17M46 13h9c0 10-5 16-13 17"
              fill="none"
              stroke="currentColor"
              strokeWidth="5"
              strokeLinecap="round"
            />
            <path
              d="m32 15 2.7 5.5 6 .9-4.3 4.2 1 6-5.4-2.9-5.4 2.9 1-6-4.3-4.2 6-.9L32 15Z"
              fill="#082f49"
            />
            <path d="M28 35h8l2 9H26l2-9Z" fill="currentColor" />
            <path d="M20 49h24l3 7H17l3-7Z" fill="currentColor" />
          </svg>
        ) : (
          <svg viewBox="0 0 64 64" focusable="false">
            <path
              d="M32 5 52 12v17c0 14-8 24-20 30C20 53 12 43 12 29V12L32 5Z"
              fill="currentColor"
            />
            <path
              d="m35 14-7 13 8 5-9 15"
              fill="none"
              stroke="#1a050a"
              strokeWidth="5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        )}
      </span>
      <h1 className="end-result-title">{won ? "VITÓRIA!" : "DERROTA!"}</h1>
    </div>
  );
}

// ações da tela final: na derrota, REVANCHE em destaque (nova
// partida do mesmo modo) e MENU discreto ao lado; na vitória
// não tem revanche (pedido do dono), só o MENU. Nos dois casos
// sem reaproveitar o placar/pontos da partida que acabou
function EndActions({
  onRematch,
  onMenu,
  note,
  won = false,
}: {
  onRematch: () => void;
  onMenu: () => void;
  note?: string;
  won?: boolean;
}) {
  return (
    <div className="end-actions">
      <div className="end-actions-row">
        {!won && (
          <button
            type="button"
            className="end-rematch"
            aria-label="Revanche: iniciar uma nova partida do mesmo modo"
            onClick={onRematch}
          >
            <span aria-hidden="true">↻</span> REVANCHE
          </button>
        )}
        <button
          type="button"
          className="end-menu"
          aria-label="Voltar ao menu"
          onClick={onMenu}
        >
          MENU
        </button>
      </div>
      {!won && note ? <p className="end-actions-note">{note}</p> : null}
    </div>
  );
}

// pontos da tela final com animação de subir de ponto: o número
// perfil do total antigo até o novo, a barrinha da divisão enche
// junto e, se subir de divisão/patente, o destaque final comemora
function PointsResult({
  delta,
  total,
  name,
  verified = false,
  xpGain,
  xpTotal,
  winsTotal,
}: {
  delta: number | null;
  total: number;
  name?: string;
  verified?: boolean;
  // vitórias no online já contando esta partida, pra
  // comemorar skin liberada por vitórias (Panda/Raposa)
  winsTotal?: number;
  // XP do nível do perfil ganho nesta partida online (só a
  // ranqueada rende XP; treino e X1 Local não sobem nível)
  xpGain?: number;
  xpTotal?: number;
}) {
  const start = total - (delta ?? 0);
  const [shown, setShown] = useState(start);
  const soundPlayedRef = useRef("");
  useEffect(() => {
    setShown(start);
    if (delta === null) return;
    const reduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    // som próprio acompanhando a contagem (uma vez por tela final)
    const soundKey = `${start}-${total}-${delta}`;
    if (soundPlayedRef.current !== soundKey) {
      soundPlayedRef.current = soundKey;
      playPointsCountSound(
        delta,
        rankOf(total).level > rankOf(start).level,
        rankOf(total).level < rankOf(start).level,
        reduced,
      );
    }
    if (delta === 0 || reduced) {
      setShown(total);
      return;
    }
    let raf = 0;
    let t0: number | null = null;
    const delay = 450;
    const duration = 2200;
    const step = (now: number) => {
      if (t0 === null) t0 = now;
      const elapsed = now - t0 - delay;
      if (elapsed < 0) {
        raf = requestAnimationFrame(step);
        return;
      }
      const t = Math.min(1, elapsed / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setShown(Math.round(start + (total - start) * eased));
      if (t < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [delta, total]);
  if (delta === null) return null;
  const rank = rankOf(shown);
  const finalRank = rankOf(total);
  const prevRank = rankOf(start);
  const promoted = finalRank.level > prevRank.level;
  const demoted = finalRank.level < prevRank.level;
  const finished = shown === total;
  const span = rank.nextMin !== null ? rank.nextMin - rank.divisionMin : 1;
  const done = rank.nextMin !== null ? shown - rank.divisionMin : 1;
  return (
    <div className="points-card" role="status">
      {delta !== 0 && (
        <span
          className={`points-delta-badge${delta < 0 ? " down" : ""}`}
          aria-hidden="true"
        >
          {delta > 0 ? `+${delta}` : `−${Math.abs(delta)}`}
        </span>
      )}
      <p className="points-result">
        {delta > 0
          ? `⭐ +${delta} pontos!`
          : delta < 0
            ? `−${Math.abs(delta)} pontos…`
            : `Você ficou com ${fmtPoints(total)} pontos — vence a próxima pra subir!`}
      </p>
      {/* banner da patente acompanhando a contagem: se subir de
          patente, o banner troca junto (Diamante com gema
          brilhando, Mestre vermelho de fogo com coroa) */}
      <div key={`banner-${rank.name}`} className="points-banner">
        <RankBanner
          points={shown}
          name={name}
          verified={verified}
          level={xpTotal != null ? profileLevel(xpTotal).level : undefined}
        />
      </div>
      {/* emblema da patente acompanhando a contagem: se subir de
          patente no meio da animação, o logo troca e estoura */}
      <div
        key={rank.name}
        className={`points-emblem${finished && promoted ? " promoted" : ""}`}
        style={{ color: rank.color }}
      >
        <RankEmblem name={rank.name} className="xl" pips={rank.divIdx + 1} />
      </div>
      <p
        className={`points-count${!finished ? " counting" : ""}${
          finished && promoted ? " promoted" : ""
        }`}
        style={finished && promoted ? { color: finalRank.color } : undefined}
        aria-label={`Agora você tem ${fmtPoints(total)} pontos, patente ${finalRank.label}`}
      >
        {fmtPoints(shown)} <small>pontos</small>
      </p>
      <div className="points-bar" aria-hidden="true">
        <span
          style={{
            width: `${Math.min(100, Math.max(3, (done / span) * 100))}%`,
            background: rank.color,
          }}
        />
      </div>
      {finished && rewardForPoints(total) > rewardForPoints(start) && (
        <p className="points-reward-unlock" role="status">
          {rewardForPoints(total) === 2
            ? "👑 PRÊMIO MESTRE DESBLOQUEADO! Tu liberou o Rei Dourado — equipa ele em Personagens, no menu! Teu personagem fica bem dourado, brilhando forte com halo dourado ao redor, coroa e arma dourada na partida — e tu ganhou o banner vermelho de fogo do Mestre, que tá aí em cima!"
            : "💎 PRÊMIO DIAMANTE DESBLOQUEADO! Tu liberou o Ninja Yoru — equipa ele em Personagens, no menu! Tua arma agora é azul brilhante na partida e teu banner de Diamante, com a gema brilhando, tá aí em cima!"}
        </p>
      )}
      {finished &&
        rewardForPoints(total) <= rewardForPoints(start) &&
        (() => {
          // visual do meio do caminho que essa subida liberou
          // (Panda no Prata, Raposa no Ouro, Robô na Platina)
          const newVisuals = VISUALS.filter(
            (v) =>
              (v.unlockPoints > start && v.unlockPoints <= total) ||
              (delta > 0 &&
                v.unlockWins !== null &&
                winsTotal !== undefined &&
                winsTotal >= v.unlockWins &&
                winsTotal - 1 < v.unlockWins &&
                start < v.unlockPoints),
          );
          if (newVisuals.length > 0) {
            return (
              <p className="points-reward-unlock" role="status">
                🎉 VISUAL DESBLOQUEADO! Tu liberou{" "}
                {newVisuals.map((v) => v.name).join(" e ")} — equipa
                em Personagens, no menu!
                {finalRank.tier > prevRank.tier
                  ? ` E o banner de ${finalRank.name} também é teu agora.`
                  : ""}
              </p>
            );
          }
          return finalRank.tier > prevRank.tier ? (
            <p className="points-reward-unlock" role="status">
              🏳️ Novo banner de {finalRank.name} desbloqueado! Ele
              aparece no menu, no Top Regional e na tela final.
            </p>
          ) : null;
        })()}
      {xpGain !== undefined && xpTotal !== undefined && (
        <div className="points-xp" role="status">
          <p className="points-xp-line">
            {xpGain > 0
              ? `✨ +${xpGain} XP do nível do perfil!`
              : "Sem XP dessa vez — joga a partida até o fim pra ganhar XP."}
          </p>
          {(() => {
            const lvl = profileLevel(xpTotal);
            const before = profileLevel(xpTotal - xpGain);
            return (
              <>
                <div className="points-xp-bar" aria-hidden="true">
                  <span
                    style={{
                      width: `${Math.min(100, Math.max(3, (lvl.into / lvl.need) * 100))}%`,
                    }}
                  />
                </div>
                <p className="points-xp-sub">
                  {finished && lvl.level > before.level
                    ? `🎉 Nível do perfil subiu pro ${lvl.level}!`
                    : `Nível do perfil ${lvl.level} · ${lvl.into}/${lvl.need} XP · faltam ${lvl.toNext} pro Nv ${lvl.level + 1}`}
                </p>
              </>
            );
          })()}
        </div>
      )}
      <p className="points-result points-rank-line" style={{ color: rank.color }}>
        <RankEmblem name={rank.name} className="sm" />
        <span>
          {finished && promoted
            ? `🎉 Você subiu pra ${finalRank.label}!`
            : finished && demoted
              ? `Você caiu pra ${finalRank.label}… vence pra subir de novo!`
              : rank.nextLabel
                ? `${rank.label} · faltam ${fmtPoints(rank.toNext)} pontos pra ${rank.nextLabel}`
                : `${rank.label} — a patente máxima!`}
        </span>
      </p>
    </div>
  );
}

// Selo de verificado de influenciador, desenho próprio do Rush
// Strike: só o hexágono vinho de borda dourada com o V dourado
// dentro, brilho varrendo o hexágono e glow pulsante — sem asa
// (pedido do dono, 2026-12-27: "Tira a asa e deixa só o
// verificado e depois o nome"). Vale pra toda exibição junto ao
// nome: Top Regional, perfil aberto, placar final e caixinha do
// banner de patente; a asa grande do banner de perfil
// (ProfileWing) é arte do banner e continua. Só o perfil do
// dono do jogo tem — quem decide é o servidor, provando pela
// chave do perfil aberto; nome parecido não ganha selo.
function VerifiedBadge() {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const goldId = `vb-gold-${uid}`;
  const wineId = `vb-wine-${uid}`;
  const clipId = `vb-clip-${uid}`;
  const innerHex = "21.5,2.6 25.7,5 25.7,10 21.5,12.4 17.3,10 17.3,5";
  return (
    <span
      className="verified-badge"
      role="img"
      aria-label="Perfil verificado de influenciador"
      title="Perfil verificado de influenciador"
    >
      <svg
        viewBox="15.2 0.2 12.6 14.6"
        aria-hidden="true"
        focusable="false"
      >
        <defs>
          <linearGradient id={goldId} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#fef08a" />
            <stop offset="45%" stopColor="#f59e0b" />
            <stop offset="100%" stopColor="#b45309" />
          </linearGradient>
          <linearGradient id={wineId} x1="0" y1="0" x2="0.6" y2="1">
            <stop offset="0%" stopColor="#7f1d1d" />
            <stop offset="100%" stopColor="#2a0505" />
          </linearGradient>
          <clipPath id={clipId}>
            <polygon points={innerHex} />
          </clipPath>
        </defs>
        {/* hexágono vinho com borda dourada, sem asa */}
        <polygon
          points="21.5,0.8 27.2,4.1 27.2,10.9 21.5,14.2 15.8,10.9 15.8,4.1"
          fill={`url(#${goldId})`}
        />
        <polygon points={innerHex} fill={`url(#${wineId})`} />
        <g clipPath={`url(#${clipId})`}>
          <rect
            className="verified-shine"
            x="10"
            y="-4"
            width="5"
            height="24"
            fill="rgba(255,255,255,0.55)"
          />
        </g>
        {/* V dourado */}
        <polyline
          points="18.7,4.9 21.5,10.4 24.3,4.9"
          fill="none"
          stroke={`url(#${goldId})`}
          strokeWidth="2.3"
          strokeLinecap="round"
          strokeLinejoin="round"
          style={{ filter: "drop-shadow(0 0.6px 0.6px rgba(0,0,0,0.7))" }}
        />
      </svg>
    </span>
  );
}

// Selo "V" grande do banner de perfil: hexágono de borda
// dourada, miolo vinho escuro e V dourado bem grosso, igual
// à referência da asa que o dono mandou (2026-12-28),
// desenhado em vetor pra ficar nítido em qualquer tamanho.
// Um reflexo metálico (shimmer) varre o hexágono a cada
// poucos segundos. Só aparece pra quem é verificado de
// verdade (servidor decide).
function VerifiedHexSeal() {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const metalId = `vs-metal-${uid}`;
  const wineId = `vs-wine-${uid}`;
  const clipId = `vs-clip-${uid}`;
  const innerHex = "24,6 39.6,15 39.6,33 24,42 8.4,33 8.4,15";
  return (
    <span className="profile-seal" aria-hidden="true">
      <svg viewBox="0 0 48 48" focusable="false">
        <defs>
          <linearGradient id={metalId} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#fffbe6" />
            <stop offset="38%" stopColor="#fde68a" />
            <stop offset="72%" stopColor="#f59e0b" />
            <stop offset="100%" stopColor="#92400e" />
          </linearGradient>
          <linearGradient id={wineId} x1="0" y1="0" x2="0.7" y2="1">
            <stop offset="0%" stopColor="#8a1c1c" />
            <stop offset="55%" stopColor="#5c0d0d" />
            <stop offset="100%" stopColor="#2a0505" />
          </linearGradient>
          <clipPath id={clipId}>
            <polygon points={innerHex} />
          </clipPath>
        </defs>
        {/* borda metálica clara do hexágono */}
        <polygon
          points="24,1.5 43.5,12.75 43.5,35.25 24,46.5 4.5,35.25 4.5,12.75"
          fill={`url(#${metalId})`}
          stroke="#fff7cc"
          strokeWidth="1"
          strokeLinejoin="round"
        />
        {/* miolo vinho escuro, como na referência */}
        <polygon
          points={innerHex}
          fill={`url(#${wineId})`}
          stroke="rgba(253,230,138,0.55)"
          strokeWidth="1"
          strokeLinejoin="round"
        />
        {/* faceta clara em cima, efeito de metal lapidado */}
        <polygon
          points="24,6 39.6,15 39.6,20.5 8.4,20.5 8.4,15"
          fill="#ffffff"
          opacity="0.12"
        />
        {/* reflexo metálico varrendo o selo de tempos em tempos */}
        <g clipPath={`url(#${clipId})`}>
          <rect
            className="profile-seal-shine"
            x="2"
            y="-8"
            width="9"
            height="64"
            fill="rgba(255,255,255,0.5)"
          />
        </g>
        {/* V dourado bem grosso e legível */}
        <polyline
          points="15.5,16.5 24,32.5 32.5,16.5"
          fill="none"
          stroke={`url(#${metalId})`}
          strokeWidth="6.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          style={{
            filter: "drop-shadow(0 1.5px 1px rgba(0,0,0,0.7))",
          }}
        />
      </svg>
    </span>
  );
}

// Asa branca estilizada do lado direito do banner de perfil:
// penas longas saindo da borda direita, com sombra suave e a
// ponta esquerda desvanecendo no fundo (máscara no CSS).
function ProfileWing({
  className = "profile-banner-wing",
}: {
  className?: string;
}) {
  return (
    <svg
      className={className}
      viewBox="0 0 170 84"
      preserveAspectRatio="xMaxYMid slice"
      aria-hidden="true"
      focusable="false"
    >
      {/* penas longas, da de trás pra da frente */}
      <path
        d="M170 30 C128 6 78 0 30 8 C70 18 122 30 170 42 Z"
        fill="#dfeaf3"
      />
      <path
        d="M170 38 C124 16 70 12 22 26 C66 34 120 44 170 52 Z"
        fill="#eef5fa"
      />
      <path
        d="M170 48 C128 30 76 30 30 44 C74 50 124 58 170 62 Z"
        fill="#ffffff"
      />
      <path
        d="M170 58 C136 44 92 46 52 60 C92 64 134 70 170 72 Z"
        fill="#e8f1f8"
      />
      <path
        d="M170 68 C144 58 110 60 78 72 C110 76 142 80 170 82 Z"
        fill="#d7e5f0"
      />
      {/* penas curtas em camadas perto da base da asa */}
      <path
        d="M170 26 C150 14 130 12 114 18 C132 26 152 30 170 32 Z"
        fill="#f8fbfd"
      />
      <path
        d="M170 40 C152 30 132 28 116 34 C134 42 154 46 170 46 Z"
        fill="#ffffff"
      />
      <path
        d="M170 54 C154 46 136 44 122 50 C138 57 156 60 170 60 Z"
        fill="#eef5fa"
      />
      {/* risquinhos separando as penas */}
      <g
        fill="none"
        stroke="#b9c9d8"
        strokeWidth="1.2"
        strokeLinecap="round"
        opacity="0.75"
      >
        <path d="M166 36 C124 18 76 10 38 12" />
        <path d="M166 45 C122 28 72 24 32 32" />
        <path d="M166 55 C128 40 80 38 42 48" />
        <path d="M166 64 C138 52 100 52 64 62" />
      </g>
    </svg>
  );
}

// Emblema do verificado que mora na caixinha esquerda do
// banner, NO LUGAR do personagem (pedido do dono 2026-12-28,
// referência que ele mandou: "Coloca esse também" e depois
// "a asa com selo V vai no lugar do personagem no banner,
// não junto"): asa branca grande na diagonal, penas longas
// subindo pra direita e base arredondada embaixo à esquerda,
// sobre o fundo verde-petróleo da caixinha; o selo V dourado
// (VerifiedHexSeal) fica no topo dela, sobrepondo o canto
// superior direito da moldura. Desenho próprio em vetor.
function VerifiedWingEmblem() {
  return (
    <svg
      className="profile-wing-emblem"
      viewBox="0 0 100 100"
      aria-hidden="true"
      focusable="false"
    >
      {/* penas longas, da de trás pra da frente, subindo na
          diagonal pra direita como na referência */}
      <path
        d="M26 86 C32 54 46 24 68 4 C66 30 54 60 38 84 Z"
        fill="#dfeaf3"
      />
      <path
        d="M32 88 C42 58 58 32 84 16 C76 44 60 70 44 87 Z"
        fill="#eef5fa"
      />
      <path
        d="M40 90 C52 68 70 50 92 40 C80 62 62 80 48 89 Z"
        fill="#ffffff"
      />
      <path
        d="M34 92 C48 80 64 72 82 68 C68 82 50 90 38 93 Z"
        fill="#e8f1f8"
      />
      {/* base arredondada da asa, embaixo à esquerda */}
      <path
        d="M14 82 C12 68 22 58 34 62 C44 65 46 78 38 87 C29 95 16 93 14 82 Z"
        fill="#f8fbfd"
      />
      <path
        d="M20 90 C28 84 38 82 48 84 C40 91 28 94 20 90 Z"
        fill="#ffffff"
      />
      {/* risquinhos separando as penas */}
      <g
        fill="none"
        stroke="#b9c9d8"
        strokeWidth="1.4"
        strokeLinecap="round"
        opacity="0.8"
      >
        <path d="M36 80 C44 54 55 30 66 12" />
        <path d="M44 83 C54 60 68 38 82 24" />
        <path d="M50 85 C62 68 76 54 90 46" />
        <path d="M42 89 C54 80 68 74 80 71" />
      </g>
    </svg>
  );
}

// Banner de perfil do topo do menu e da tela de perfil.
// O visual angelical/verificado é só do perfil verificado
// (o dono, provado pelo servidor — pedido dele 2026-12-27:
// "O banner verificador só pra mim porque vou verificado"):
// barra retangular com degradê preto → azul-petróleo escuro e
// pontinhos de brilho, caixinha quadrada de borda branca à
// esquerda com a asa branca grande e o selo V dourado no
// topo dela, no lugar do personagem (pedido dele 2026-12-28),
// asa branca saindo da borda direita, nome em maiúsculas
// logo ao lado do selo (sem repetir o V depois do nome) e o
// "Nv.7" numa linha só no canto inferior direito, sobre a
// asa. Quem não é verificado ganha o banner simples (classe
// "plain" no CSS): grafite escuro, sem asa, sem brilhos, sem
// selo — só avatar, nome, patente, barrinha fina de XP e Nv.
// Pontos e ícones ficam fora do banner, na faixa limpa logo
// abaixo dele no menu.
function ProfileBanner({
  name,
  points,
  verified = false,
  level,
  xpInto,
  xpNeed,
  avatarId,
  country,
  showXp = true,
}: {
  name: string;
  points: number;
  verified?: boolean;
  level: number;
  xpInto: number;
  xpNeed: number;
  // false no perfil de outro jogador: XP é só do dono da
  // conta (sem barrinha nem número no aria-label); o Nv.
  // continua aparecendo
  showXp?: boolean;
  // skin/personagem equipado; sem ele (perfil de outro
  // jogador, que não manda a skin) vai o emblema da patente
  avatarId?: CharacterId;
  // país já formatado (bandeira + nome), mostrado sob a
  // patente no cartão de jogador da tela de perfil
  country?: string;
}) {
  const rank = rankOf(points);
  const xpPct =
    xpNeed > 0 ? Math.min(100, Math.max(3, (xpInto / xpNeed) * 100)) : 3;
  return (
    <span
      className={`profile-banner tier-${rank.tier}${verified ? " verified" : " plain"}`}
      style={{ "--profile-rank-color": rank.color } as CSSProperties}
      role="img"
      aria-label={`Banner de ${name}${verified ? ", verificado de influenciador" : ""}: patente ${rank.label}, nível ${level}${showXp ? `, ${xpInto} de ${xpNeed} XP` : ""}`}
    >
      {/* asa branca só no banner do verificado */}
      {verified && <ProfileWing />}
      <span
        className={`profile-banner-avatar${verified || !avatarId ? " emblem-only" : ""}`}
        aria-hidden="true"
      >
        <span className="profile-banner-avatar-clip">
          {verified ? (
            /* verificado: asa branca grande no lugar do
               personagem, com o selo V dourado no topo dela */
            <VerifiedWingEmblem />
          ) : avatarId ? (
            <CharacterPreview
              id={avatarId}
              className="profile-banner-avatar-img"
            />
          ) : (
            <RankEmblem
              name={rank.name}
              pips={rank.divIdx + 1}
              className="profile-banner-avatar-emblem"
            />
          )}
        </span>
        {verified && <VerifiedHexSeal />}
      </span>
      <span className="profile-banner-text">
        <b className="profile-banner-name">{name}</b>
        <span className="profile-banner-rank">
          <RankEmblem name={rank.name} pips={rank.divIdx + 1} />
          <span>{rank.label}</span>
        </span>
        {country && (
          <span className="profile-banner-country">{country}</span>
        )}
        {/* só a barrinha fina: os números do XP ficam no
            perfil, pra não cair em cima das penas da asa;
            no perfil de outro jogador nem a barrinha vai */}
        {showXp && (
          <span className="profile-banner-xp" aria-hidden="true">
            <span className="profile-banner-xp-bar">
              <span style={{ width: `${xpPct}%` }} />
            </span>
          </span>
        )}
      </span>
      <span className="profile-banner-level">
        <small>Nv.</small>
        <b>{level}</b>
      </span>
    </span>
  );
}

// chuva de confete da tela de vitória (pedaços coloridos caindo)
function Confetti() {
  const pieces = useMemo(() => {
    const colors = ["#38bdf8", "#fb4d6d", "#facc15", "#4ade80", "#a78bfa", "#ffffff"];
    return Array.from({ length: 70 }, (_, i) => ({
      left: (i * 37.7 + 11) % 100,
      delay: ((i * 53) % 100) / 55,
      duration: 2.6 + ((i * 29) % 100) / 60,
      size: 6 + ((i * 17) % 7),
      color: colors[i % colors.length] ?? "#ffffff",
      round: i % 4 === 0,
      sway: ((i * 41) % 61) - 30,
    }));
  }, []);
  return (
    <div className="confetti" aria-hidden="true">
      {pieces.map((p, i) => (
        <span
          key={i}
          style={
            {
              left: `${p.left}%`,
              width: p.size,
              height: p.round ? p.size : p.size * 0.45,
              background: p.color,
              borderRadius: p.round ? "50%" : 2,
              animationDelay: `${p.delay}s`,
              animationDuration: `${p.duration}s`,
              "--sway": `${p.sway}px`,
            } as CSSProperties
          }
        />
      ))}
    </div>
  );
}

function loadToken(): string {
  if (!savedGame.token) {
    savedGame.token = `t${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;
  }
  return savedGame.token;
}

function loadSavedRoom(): RoomInfo | null {
  const room = savedGame.room;
  if (!room) return null;
  // sala salva com o id antigo da arena que saiu
  // ("faroeste") entra na Porto Pirata, que ocupou o lugar
  const arena = room.arena ? normalizeArenaId(room.arena) : undefined;
  return { code: room.code, slot: room.slot, arena, matched: room.matched };
}

// Partida ranqueada em andamento neste aparelho (busca online:
// contra jogador real, com o código da sala, ou contra o Bot que
// caiu da busca). Ela é registrada no servidor quando começa
// (matchId) e fica salva aqui enquanto não termina. Fechar o
// jogo de qualquer jeito no meio — X do app, voltar, recarregar,
// fechar a aba — manda o abandono pro servidor na hora do
// fechamento e ele desconta a derrota da patente uma vez só,
// mesmo sem voltar pro menu nem reabrir o jogo. Se o aviso não
// sair (app morto pelo sistema), reabrir com a pendência também
// desconta e mostra o aviso com a pontuação nova já descontada.
// Terminar a partida (vitória/derrota), o rival sair primeiro ou
// sair pelo botão fecha o registro, sem perda dobrada.
interface RankedPending {
  kind: "online" | "bot";
  code?: string;
  slot?: 0 | 1;
  matchId?: string;
  // desfecho já decidido neste aparelho (vitória, derrota,
  // abandono pelo Sair ou rival que saiu) mas ainda não
  // confirmado pelo servidor: a pendência fica salva com ele
  // até o servidor fechar a partida, pra fechar o jogo logo
  // depois de sair/terminar não desfazer o desconto (nem
  // transformar partida terminada em abandono). Sem desfecho
  // salvo, reabrir com a pendência é abandono.
  outcome?: "won" | "lost" | "forfeited" | "cancelled";
  // quando a partida foi registrada: sair/fechar ainda na
  // contagem (busca/entrada) não conta derrota
  startedAt?: number;
}
function loadRankedPending(): RankedPending | null {
  const pending = savedGame.rankedMatch;
  if (!pending) return null;
  const matchId =
    typeof pending.matchId === "string" && pending.matchId.length >= 8
      ? pending.matchId
      : undefined;
  const outcome =
    pending.outcome === "won" ||
    pending.outcome === "lost" ||
    pending.outcome === "forfeited" ||
    pending.outcome === "cancelled"
      ? pending.outcome
      : undefined;
  const startedAt =
    typeof pending.startedAt === "number" && pending.startedAt > 0
      ? pending.startedAt
      : undefined;
  if (pending.kind === "bot") return { kind: "bot", matchId, outcome, startedAt };
  if (pending.kind === "online" && typeof pending.code === "string") {
    return {
      kind: "online",
      code: pending.code,
      slot: pending.slot === 0 || pending.slot === 1 ? pending.slot : undefined,
      matchId,
      outcome,
      startedAt,
    };
  }
  return null;
}
function newRankedMatchId(): string {
  try {
    return crypto.randomUUID();
  } catch {
    return `m-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
  }
}
// aviso de fechamento (X do app, voltar, recarregar, fechar
// a aba) sai pela ação normal do servidor, que trata aviso
// repetido sem descontar duas vezes. Se o aviso não sair, a
// varredura do servidor pega quem sumiu e desconta do mesmo
// jeito.
function saveRankedPending(pending: RankedPending | null) {
  savedGame.rankedMatch = pending;
}

// Tela cheia de verdade nem sempre é liberada: dentro do app o jogo
// roda numa janelinha (iframe/webview) sem permissão de tela cheia,
// então o pedido é recusado e antes o botão ⛶ parecia morto — o erro
// era engolido em silêncio. Agora o pedido devolve se entrou mesmo;
// se o app bloquear, o botão expande a arena pra ocupar toda a área
// disponível (modo expandido) e avisa na tela. Tocar de novo volta.
type FsElement = HTMLElement & { webkitRequestFullscreen?: () => void };
type FsDocument = Document & {
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => void;
};

function nativeFullscreenElement(): Element | null {
  const d = document as FsDocument;
  return document.fullscreenElement ?? d.webkitFullscreenElement ?? null;
}

// Tenta entrar em tela cheia de verdade (no elemento do jogo e, se
// não der, na página toda). Devolve true só se entrou mesmo.
async function requestNativeFullscreen(el?: HTMLElement | null): Promise<boolean> {
  if (nativeFullscreenElement()) {
    lockPortrait();
    return true;
  }
  const candidates: FsElement[] = [];
  if (el) candidates.push(el as FsElement);
  if (document.documentElement !== el) {
    candidates.push(document.documentElement as FsElement);
  }
  // janelinha sem permissão: nem adianta pedir, vai pro expandido
  const anyWebkit = candidates.some((c) => typeof c.webkitRequestFullscreen === "function");
  if (document.fullscreenEnabled === false && !anyWebkit) return false;
  for (const candidate of candidates) {
    try {
      if (candidate.requestFullscreen) {
        // navigationUI "hide" esconde as barras do navegador no Android
        try {
          await candidate.requestFullscreen({
            navigationUI: "hide",
          } as FullscreenOptions);
        } catch {
          await candidate.requestFullscreen();
        }
      } else if (candidate.webkitRequestFullscreen) {
        candidate.webkitRequestFullscreen();
      } else {
        continue;
      }
    } catch {
      continue;
    }
    if (nativeFullscreenElement()) {
      lockPortrait();
      return true;
    }
    // tem webview que aceita o pedido mas não entra: confirma de novo
    await new Promise((r) => setTimeout(r, 80));
    if (nativeFullscreenElement()) {
      lockPortrait();
      return true;
    }
  }
  return false;
}

async function exitNativeFullscreen(): Promise<void> {
  try {
    const d = document as FsDocument;
    if (document.exitFullscreen) await document.exitFullscreen();
    else d.webkitExitFullscreen?.();
  } catch {
    /* já saiu ou o app não deixa: o aviso na tela explica */
  }
}

// Pedido silencioso ao começar a partida (JOGAR...): se o
// aparelho liberar, entra em tela cheia; se bloquear, nada muda —
// quem expande o jogo é o botão ⛶, que o jogador apertou querendo.
function goFullscreen() {
  void requestNativeFullscreen();
}

function lockPortrait() {
  try {
    const orientation = screen.orientation as ScreenOrientation & {
      lock?: (o: string) => Promise<void>;
    };
    const p = orientation.lock?.("portrait");
    if (p && p.catch) p.catch(() => {});
  } catch {
    /* palco vertical já mantém o jogo em pé */
  }
}

// ---------- editor de botões (estilo Free Fire) ----------
// Tela cheia por cima do menu: arrasta cada botão (joystick,
// atirar, escudo, kit, granada) pra onde quiser, muda o tamanho do
// botão escolhido (ou de todos de uma vez) e a transparência de
// todos os botões. Cada mudança já salva no perfil na hora, igual
// às outras configurações; "Voltar ao padrão" apaga o layout salvo,
// volta a transparência ao padrão e os botões voltam pro lugar de
// sempre. No mesmo celular, o vermelho usa o mesmo layout
// espelhado pra ponta dele.
// ícones em vetor da prévia (mesmo desenho dos menus novos,
// sem emoji); o atirar fica sem nada no meio, igual ao botão
// na partida: só o anel limpo com o rótulo ATIRAR
const CONTROL_ICON: Record<ControlId, LobbyIconName | null> = {
  joy: "joystick",
  fire: null,
  shield: "escudo",
  kit: "cura",
  grenade: "granada",
};

function ControlsEditor({
  layout,
  opacity,
  onChange,
  onOpacityChange,
  onClose,
}: {
  layout: ControlsLayout | null;
  opacity: number;
  onChange: (layout: ControlsLayout | null) => void;
  onOpacityChange: (opacity: number) => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState<ControlsLayout>(
    () => layout ?? defaultControlsLayout(window.innerWidth, window.innerHeight),
  );
  const [selected, setSelected] = useState<ControlId>("fire");
  const stageRef = useRef<HTMLDivElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{ id: ControlId; dx: number; dy: number } | null>(null);

  const apply = (next: ControlsLayout) => {
    setDraft(next);
    onChange(next);
  };

  const moveTo = (id: ControlId, cx: number, cy: number) => {
    const stage = stageRef.current;
    if (!stage) return;
    const rect = stage.getBoundingClientRect();
    const r = CONTROL_BASE_R[id] * draft[id].scale;
    // não deixa o botão sumir atrás do painel de cima nem pra fora
    // da tela: o centro fica sempre alcançável pelo dedo
    const topLimit = (panelRef.current?.getBoundingClientRect().bottom ?? 0) + r * 0.35;
    const x = Math.max(r, Math.min(rect.width - r, cx));
    const y = Math.max(topLimit, Math.min(rect.height - r, cy));
    apply({
      ...draft,
      [id]: clampSpot({ ...draft[id], x: x / rect.width, y: y / rect.height }),
    });
  };

  const onPointerDown = (id: ControlId) => (e: ReactPointerEvent<HTMLButtonElement>) => {
    unlockAudio();
    setSelected(id);
    const stage = stageRef.current;
    if (!stage) return;
    const rect = stage.getBoundingClientRect();
    dragRef.current = {
      id,
      dx: draft[id].x * rect.width - (e.clientX - rect.left),
      dy: draft[id].y * rect.height - (e.clientY - rect.top),
    };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* sem captura, o arrasto segue com os eventos normais */
    }
  };

  const onPointerMove = (e: ReactPointerEvent<HTMLButtonElement>) => {
    const drag = dragRef.current;
    const stage = stageRef.current;
    if (!drag || !stage) return;
    const rect = stage.getBoundingClientRect();
    moveTo(drag.id, e.clientX - rect.left + drag.dx, e.clientY - rect.top + drag.dy);
  };

  const endDrag = () => {
    dragRef.current = null;
  };

  // setas do teclado também movem o botão escolhido (acessibilidade)
  const onKeyDown = (id: ControlId) => (e: ReactKeyboardEvent<HTMLButtonElement>) => {
    const step = e.shiftKey ? 0.04 : 0.01;
    const spot = draft[id];
    if (e.key === "ArrowLeft") apply({ ...draft, [id]: clampSpot({ ...spot, x: spot.x - step }) });
    else if (e.key === "ArrowRight") apply({ ...draft, [id]: clampSpot({ ...spot, x: spot.x + step }) });
    else if (e.key === "ArrowUp") apply({ ...draft, [id]: clampSpot({ ...spot, y: spot.y - step }) });
    else if (e.key === "ArrowDown") apply({ ...draft, [id]: clampSpot({ ...spot, y: spot.y + step }) });
    else return;
    e.preventDefault();
  };

  const setScale = (id: ControlId, scale: number) => {
    apply({ ...draft, [id]: clampSpot({ ...draft[id], scale }) });
  };

  // aumenta/diminui todos os botões juntos, mantendo a diferença
  // de tamanho entre eles
  const scaleAll = (factor: number) => {
    const next = {} as ControlsLayout;
    for (const id of CONTROL_IDS) {
      next[id] = clampSpot({ ...draft[id], scale: draft[id].scale * factor });
    }
    apply(next);
  };

  const resetDefault = () => {
    unlockAudio();
    setDraft(defaultControlsLayout(window.innerWidth, window.innerHeight));
    onChange(null);
    onOpacityChange(CONTROLS_OPACITY_DEFAULT);
  };

  const sel = draft[selected];
  // preenchimento azul-gelo das barrinhas (só visual do slider)
  const sizeFill =
    ((sel.scale - CONTROL_SCALE_MIN) / (CONTROL_SCALE_MAX - CONTROL_SCALE_MIN)) * 100;
  const opacityFill =
    ((opacity - CONTROLS_OPACITY_MIN) /
      (CONTROLS_OPACITY_MAX - CONTROLS_OPACITY_MIN)) *
    100;

  return (
    <div className="controls-editor" role="dialog" aria-label="Editar botões da partida">
      <img src={menuWallpaper} alt="" aria-hidden="true" className="menu-wallpaper" />
      <div className="controls-stage" ref={stageRef}>
        {CONTROL_IDS.map((id) => {
          const spot = draft[id];
          const d = CONTROL_BASE_R[id] * spot.scale * 2;
          const icon = CONTROL_ICON[id];
          return (
            <button
              key={id}
              type="button"
              className={`ctl-btn ctl-${id}${selected === id ? " selected" : ""}`}
              style={{
                left: `${spot.x * 100}%`,
                top: `${spot.y * 100}%`,
                width: Math.max(54, d),
                height: Math.max(54, d),
                // prévia da transparência: o botão no editor some
                // do mesmo jeito que vai sumir na partida
                opacity,
              }}
              aria-label={`${CONTROL_LABEL[id]}: arrasta pra mover, toca pra escolher e mudar o tamanho`}
              aria-pressed={selected === id}
              onPointerDown={onPointerDown(id)}
              onPointerMove={onPointerMove}
              onPointerUp={endDrag}
              onPointerCancel={endDrag}
              onKeyDown={onKeyDown(id)}
              onFocus={() => setSelected(id)}
            >
              <span
                className="ctl-circle"
                style={{ width: d, height: d }}
                aria-hidden="true"
              >
                {icon ? <LobbyIcon name={icon} className="ctl-glyph" /> : null}
              </span>
              <span className="ctl-label" aria-hidden="true">
                {CONTROL_LABEL[id]}
              </span>
            </button>
          );
        })}
      </div>
      <div className="controls-panel" ref={panelRef}>
        <div className="controls-panel-inner">
          <div className="controls-panel-row controls-head">
            <span className="controls-head-icon" aria-hidden="true">
              <LobbyIcon name="controle" />
            </span>
            <b>EDITAR BOTÕES</b>
            <button type="button" className="controls-done" onClick={onClose}>
              <LobbyIcon name="check" />
              PRONTO
            </button>
          </div>
          <p className="controls-hint">
            Arrasta cada botão pra onde quiser. Toca num botão pra mudar o
            tamanho dele; a transparência vale pra todos. Salva sozinho.
          </p>
          <div className="controls-group">
            <label className="controls-slider-label" htmlFor="ctl-size">
              <span>TAMANHO</span>
              <span className="controls-selected-chip">
                <LobbyIcon name={CONTROL_ICON[selected] ?? "mira"} />
                {CONTROL_LABEL[selected]}
              </span>
              <span className="controls-slider-value">
                {Math.round(sel.scale * 100)}%
              </span>
            </label>
            <input
              id="ctl-size"
              className="controls-slider"
              type="range"
              min={Math.round(CONTROL_SCALE_MIN * 100)}
              max={Math.round(CONTROL_SCALE_MAX * 100)}
              step={5}
              value={Math.round(sel.scale * 100)}
              style={{ "--fill": `${sizeFill}%` } as CSSProperties}
              aria-label={`Tamanho do botão ${CONTROL_LABEL[selected]}`}
              onChange={(e) => setScale(selected, Number(e.target.value) / 100)}
            />
          </div>
          <div className="controls-group">
            <label className="controls-slider-label" htmlFor="ctl-opacity">
              <span>TRANSPARÊNCIA DOS BOTÕES</span>
              <span className="controls-slider-value">
                {Math.round(opacity * 100)}% visível
              </span>
            </label>
            <input
              id="ctl-opacity"
              className="controls-slider"
              type="range"
              min={Math.round(CONTROLS_OPACITY_MIN * 100)}
              max={Math.round(CONTROLS_OPACITY_MAX * 100)}
              step={5}
              value={Math.round(opacity * 100)}
              style={{ "--fill": `${opacityFill}%` } as CSSProperties}
              aria-label="Transparência dos botões na partida"
              onChange={(e) =>
                onOpacityChange(clampControlsOpacity(Number(e.target.value) / 100))
              }
            />
            <div className="controls-slider-captions" aria-hidden="true">
              <span>mais transparente</span>
              <span>menos transparente</span>
            </div>
          </div>
          <div className="controls-panel-row controls-actions">
            <span className="controls-all-label">TODOS</span>
            <button
              type="button"
              className="controls-step"
              aria-label="Diminuir todos os botões"
              onClick={() => scaleAll(0.9)}
            >
              −
            </button>
            <button
              type="button"
              className="controls-step"
              aria-label="Aumentar todos os botões"
              onClick={() => scaleAll(1.1)}
            >
              +
            </button>
            <button type="button" className="controls-reset" onClick={resetDefault}>
              <LobbyIcon name="atualizar" />
              VOLTAR AO PADRÃO
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// histórico do online no perfil (o teu e o do adversário, ao
// tocar nele no Top Regional): vitórias, derrotas, partidas
// jogadas e aproveitamento
function ProfileRecord({
  wins,
  losses,
  whose,
}: {
  wins: number;
  losses: number;
  whose: string;
}) {
  const played = wins + losses;
  const winRate = played > 0 ? Math.round((wins / played) * 100) : 0;
  return (
    <div
      className="profile-record"
      role="img"
      aria-label={`${whose} na Ranqueada: ${wins} vitórias, ${losses} derrotas, ${played} partidas jogadas, aproveitamento de ${winRate} por cento`}
    >
      <div className="profile-record-stat wins">
        <small>Vitórias</small>
        <b>{fmtPoints(wins)}</b>
      </div>
      <div className="profile-record-stat losses">
        <small>Derrotas</small>
        <b>{fmtPoints(losses)}</b>
      </div>
      <div className="profile-record-stat played">
        <small>Partidas</small>
        <b>{fmtPoints(played)}</b>
      </div>
      <div className="profile-record-stat rate">
        <small>Aproveitamento</small>
        <b>{played > 0 ? `${winRate}%` : "—"}</b>
      </div>
    </div>
  );
}

// Bloco de progresso do perfil: barra dourada de pontos
// dentro da divisão atual e barra azul-gelo de XP do nível,
// com os números reais do rankOf/profileLevel. No perfil de
// outro jogador (showXp=false) ficam só os pontos: XP é só
// do dono da conta, sem barra nem texto de XP.
function ProfileProgress({
  points,
  level,
  xpInto,
  xpNeed,
  xpToNext,
  showXp = true,
}: {
  points: number;
  level: number;
  xpInto: number;
  xpNeed: number;
  xpToNext: number;
  showXp?: boolean;
}) {
  const rank = rankOf(points);
  const span =
    rank.nextMin !== null ? Math.max(1, rank.nextMin - rank.divisionMin) : 1;
  const pointsPct =
    rank.nextMin !== null
      ? Math.min(
          100,
          Math.max(3, ((points - rank.divisionMin) / span) * 100),
        )
      : 100;
  const xpPct =
    xpNeed > 0 ? Math.min(100, Math.max(3, (xpInto / xpNeed) * 100)) : 3;
  return (
    <div className="profile-progress">
      <div className="profile-progress-row">
        <b className="profile-progress-points">
          <LobbyIcon name="estrela" />
          {fmtPoints(points)} Pontos
        </b>
        <span>
          {rank.nextLabel
            ? `Faltam ${fmtPoints(rank.toNext)} pra ${rank.nextLabel}`
            : "Patente máxima!"}
        </span>
      </div>
      <span className="profile-progress-bar points" aria-hidden="true">
        <span style={{ width: `${pointsPct}%` }} />
      </span>
      {showXp && (
        <>
          <span className="profile-progress-bar xp" aria-hidden="true">
            <span style={{ width: `${xpPct}%` }} />
          </span>
          <div className="profile-progress-row xp-row">
            <span>
              {fmtPoints(xpInto)} / {fmtPoints(xpNeed)} XP
            </span>
            <span>
              Faltam {fmtPoints(xpToNext)} pro Nv. {level + 1}
            </span>
          </div>
        </>
      )}
    </div>
  );
}

// Prévia de frente de cada personagem (tela Personagens e
// destaque no menu), desenhada em vetor no mesmo estilo do
// desenho da partida: o gatinho é o da foto que o dono mandou
// — pretinho, olhos amarelos bravos, orelha e nariz rosas.
// Os animais ficam com os braços pra baixo nas laterais,
// segurando a arma atravessada no corpo, igual ao soldado
// (nada de braços cruzados na barriga).
// Braços dos animais na prévia, na pose do soldado: pra baixo
// nas laterais do corpo, ombrinhos redondos, arma atravessada
// na diagonal e as patinhas nas pontas dela.
function AnimalArms({
  cx,
  arm,
  outline,
  paw,
  // cores da arma atravessada: o Gatinho Preto leva contorno
  // claro/metalizado, senão a arma escura some no pelo preto
  gunBody = "#22262e",
  gunStroke = "#050607",
  gunLight = "#39404d",
  gunDark = "#161a20",
}: {
  cx: number;
  arm: string;
  outline: string;
  paw: string;
  gunBody?: string;
  gunStroke?: string;
  gunLight?: string;
  gunDark?: string;
}) {
  return (
    <>
      <path
        d={`M${cx - 20} 88 Q${cx - 34} 102 ${cx - 26} 114`}
        fill="none"
        stroke={outline}
        strokeWidth="15"
        strokeLinecap="round"
      />
      <path
        d={`M${cx - 20} 88 Q${cx - 34} 102 ${cx - 26} 114`}
        fill="none"
        stroke={arm}
        strokeWidth="11"
        strokeLinecap="round"
      />
      <path
        d={`M${cx + 20} 88 Q${cx + 34} 102 ${cx + 26} 114`}
        fill="none"
        stroke={outline}
        strokeWidth="15"
        strokeLinecap="round"
      />
      <path
        d={`M${cx + 20} 88 Q${cx + 34} 102 ${cx + 26} 114`}
        fill="none"
        stroke={arm}
        strokeWidth="11"
        strokeLinecap="round"
      />
      <circle cx={cx - 23} cy="86" r="8" fill={arm} stroke={outline} strokeWidth="2" />
      <circle cx={cx + 23} cy="86" r="8" fill={arm} stroke={outline} strokeWidth="2" />
      {/* arma atravessada no corpo, igual à do soldado */}
      <g transform={`rotate(24 ${cx} 104)`}>
        <rect x={cx - 36} y="99" width="58" height="9" rx="4" fill={gunBody} stroke={gunStroke} strokeWidth="1.8" />
        <rect x={cx - 33} y="100.6" width="50" height="2.2" rx="1.1" fill={gunLight} />
        <rect x={cx + 20} y="101" width="18" height="5" rx="2" fill={gunLight} stroke={gunStroke} strokeWidth="1.2" />
        <rect x={cx - 12} y="107" width="8" height="13" rx="2" fill={gunDark} stroke={gunStroke} strokeWidth="1.2" transform={`rotate(14 ${cx - 8} 108)`} />
        <rect x={cx - 8} y="93" width="12" height="6" rx="2" fill={gunDark} stroke={gunStroke} strokeWidth="1.2" />
      </g>
      <circle cx={cx - 26} cy="114" r="6.5" fill={paw} stroke={outline} strokeWidth="1.8" />
      <circle cx={cx + 26} cy="114" r="6.5" fill={paw} stroke={outline} strokeWidth="1.8" />
    </>
  );
}

function CharacterPreview({
  id,
  className = "",
}: {
  id: CharacterId;
  className?: string;
}) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  if (id === "dourado") {
    // Skin do Mestre redesenhada pra valer a pena pegar Mestre:
    // armadura dourada metálica com degradê e brilho (peitoral,
    // ombreiras em camadas, manoplas, grevas), capa vermelha com
    // borda dourada, máscara dourada ornamentada, coroa alta de
    // gemas, gema vermelha no peito e fuzil dourado detalhado —
    // acabamento profissional, bem acima das outras skins.
    const g = `url(#gold-${uid})`;
    const gd = `url(#goldDark-${uid})`;
    const cape = `url(#cape-${uid})`;
    const gem = `url(#gem-${uid})`;
    return (
      <svg viewBox="0 0 120 140" className={className} aria-hidden="true">
        <defs>
          <linearGradient id={`gold-${uid}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#fff8d6" />
            <stop offset=".28" stopColor="#fde68a" />
            <stop offset=".52" stopColor="#facc15" />
            <stop offset=".78" stopColor="#d97706" />
            <stop offset="1" stopColor="#92400e" />
          </linearGradient>
          <linearGradient id={`goldDark-${uid}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#f59e0b" />
            <stop offset=".55" stopColor="#b45309" />
            <stop offset="1" stopColor="#78350f" />
          </linearGradient>
          <linearGradient id={`cape-${uid}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#b91c1c" />
            <stop offset=".55" stopColor="#7f1d1d" />
            <stop offset="1" stopColor="#450a0a" />
          </linearGradient>
          <radialGradient id={`gem-${uid}`} cx=".35" cy=".3" r=".9">
            <stop offset="0" stopColor="#fecaca" />
            <stop offset=".45" stopColor="#ef4444" />
            <stop offset="1" stopColor="#7f1d1d" />
          </radialGradient>
          <radialGradient id={`halo-${uid}`} cx=".5" cy=".5" r=".5">
            <stop offset="0" stopColor="rgba(254,243,199,.85)" />
            <stop offset=".55" stopColor="rgba(250,204,21,.35)" />
            <stop offset="1" stopColor="rgba(250,204,21,0)" />
          </radialGradient>
        </defs>
        <circle cx="60" cy="68" r="56" fill={`url(#halo-${uid})`} />
        <circle cx="60" cy="68" r="50" fill="none" stroke="rgba(253,230,138,.55)" strokeWidth="1.6" strokeDasharray="3 7" strokeLinecap="round" />
        <ellipse cx="60" cy="133" rx="34" ry="5.5" fill="rgba(0,0,0,.45)" />
        {/* capa vermelha atrás, com borda dourada */}
        <path d="M40 46 Q16 66 20 130 Q34 120 46 131 L48 58 Z" fill={cape} stroke="#facc15" strokeWidth="1.8" strokeLinejoin="round" />
        <path d="M80 46 Q104 66 100 130 Q86 120 74 131 L72 58 Z" fill={cape} stroke="#facc15" strokeWidth="1.8" strokeLinejoin="round" />
        <path d="M34 62 Q28 94 30 122 M86 62 Q92 94 90 122" fill="none" stroke="rgba(0,0,0,.35)" strokeWidth="3" strokeLinecap="round" />
        {/* pernas com grevas douradas + sabatões pontudos */}
        <path d="M44 94 L56 94 L55 122 L45 122 Z" fill={g} stroke="#78350f" strokeWidth="2" strokeLinejoin="round" />
        <path d="M64 94 L76 94 L75 122 L65 122 Z" fill={g} stroke="#78350f" strokeWidth="2" strokeLinejoin="round" />
        <path d="M44 104 L56 104 M44 113 L55 113 M64 104 L76 104 M65 113 L76 113" stroke="rgba(120,53,15,.75)" strokeWidth="2" />
        <circle cx="50" cy="97" r="4.6" fill={gd} stroke="#451a03" strokeWidth="1.6" />
        <circle cx="70" cy="97" r="4.6" fill={gd} stroke="#451a03" strokeWidth="1.6" />
        <path d="M40 122 L57 122 L60 132 L38 132 Q36 126 40 122 Z" fill={gd} stroke="#451a03" strokeWidth="2" strokeLinejoin="round" />
        <path d="M63 122 L80 122 Q84 126 82 132 L60 132 Z" fill={gd} stroke="#451a03" strokeWidth="2" strokeLinejoin="round" />
        {/* tronco: peitoral de armadura com placas e gema central */}
        <path d="M36 54 Q60 44 84 54 L80 96 Q60 104 40 96 Z" fill={g} stroke="#78350f" strokeWidth="2.4" strokeLinejoin="round" />
        <path d="M40 60 Q50 54 58 62 Q50 72 41 70 Z M80 60 Q70 54 62 62 Q70 72 79 70 Z" fill="rgba(255,248,214,.5)" stroke="rgba(120,53,15,.8)" strokeWidth="1.8" strokeLinejoin="round" />
        <path d="M60 58 L60 88" stroke="rgba(120,53,15,.85)" strokeWidth="2.4" strokeLinecap="round" />
        <path d="M44 78 Q60 84 76 78 M45 86 Q60 92 75 86" fill="none" stroke="rgba(120,53,15,.7)" strokeWidth="2" />
        <path d="M60 64 L66 72 L60 82 L54 72 Z" fill={gem} stroke="#fde68a" strokeWidth="1.8" strokeLinejoin="round" />
        <circle cx="57.5" cy="69" r="1.7" fill="rgba(255,255,255,.9)" />
        <rect x="39" y="93" width="42" height="8" rx="3" fill={gd} stroke="#451a03" strokeWidth="1.8" />
        <rect x="53" y="92" width="14" height="10" rx="3" fill={g} stroke="#451a03" strokeWidth="1.8" />
        <path d="M60 94 L63 97 L60 100 L57 97 Z" fill={gem} />
        {/* braços com manoplas */}
        <path d="M38 62 Q24 76 30 96" fill="none" stroke="#d97706" strokeWidth="12" strokeLinecap="round" />
        <path d="M82 62 Q96 76 90 96" fill="none" stroke="#d97706" strokeWidth="12" strokeLinecap="round" />
        <path d="M36 60 Q24 74 29 93" fill="none" stroke="#fde68a" strokeWidth="4" strokeLinecap="round" opacity=".8" />
        <path d="M84 60 Q96 74 91 93" fill="none" stroke="#fde68a" strokeWidth="4" strokeLinecap="round" opacity=".8" />
        {/* ombreiras em camadas com ponta */}
        <path d="M24 58 Q30 42 48 46 Q50 58 42 64 Q30 66 24 58 Z" fill={g} stroke="#78350f" strokeWidth="2.2" strokeLinejoin="round" />
        <path d="M96 58 Q90 42 72 46 Q70 58 78 64 Q90 66 96 58 Z" fill={g} stroke="#78350f" strokeWidth="2.2" strokeLinejoin="round" />
        <path d="M28 56 Q36 50 45 52 M92 56 Q84 50 75 52" fill="none" stroke="rgba(120,53,15,.8)" strokeWidth="2" />
        <path d="M30 47 L26 38 L36 44 Z M90 47 L94 38 L84 44 Z" fill={gd} stroke="#451a03" strokeWidth="1.6" strokeLinejoin="round" />
        {/* fuzil dourado atravessado, detalhado */}
        <g transform="rotate(22 60 86)">
          <rect x="20" y="81" width="62" height="10" rx="4" fill="#292524" stroke="#facc15" strokeWidth="1.8" />
          <rect x="24" y="83.5" width="52" height="3" rx="1.5" fill={g} />
          <rect x="80" y="83" width="20" height="6" rx="2.5" fill={gd} stroke="#451a03" strokeWidth="1.4" />
          <rect x="97" y="82" width="5" height="8" rx="1.6" fill={g} stroke="#451a03" strokeWidth="1.2" />
          <rect x="46" y="90" width="9" height="15" rx="2.5" fill={gd} stroke="#451a03" strokeWidth="1.4" transform="rotate(13 50 91)" />
          <rect x="50" y="74" width="15" height="7" rx="3" fill="#292524" stroke="#facc15" strokeWidth="1.5" />
          <circle cx="63" cy="77.5" r="2.4" fill="#38bdf8" stroke="#fde68a" strokeWidth="1" />
          <path d="M34 86 L38 86 L36 90 Z" fill={gem} />
        </g>
        <circle cx="32" cy="98" r="6.6" fill={g} stroke="#78350f" strokeWidth="2" />
        <circle cx="88" cy="98" r="6.6" fill={g} stroke="#78350f" strokeWidth="2" />
        <path d="M28 95 L36 95 M84 95 L92 95" stroke="rgba(120,53,15,.8)" strokeWidth="1.8" />
        {/* cabeça: pele com sombreamento, olhos âmbar, máscara dourada */}
        <ellipse cx="41" cy="36" rx="3.4" ry="5" fill="#d99a68" stroke="#92400e" strokeWidth="1.4" />
        <ellipse cx="79" cy="36" rx="3.4" ry="5" fill="#d99a68" stroke="#92400e" strokeWidth="1.4" />
        <path d="M42 30 Q42 16 60 16 Q78 16 78 30 Q78 46 68 52 Q60 56 52 52 Q42 46 42 30 Z" fill="#e8b48c" stroke="#92400e" strokeWidth="2.2" strokeLinejoin="round" />
        <path d="M70 20 Q78 28 76 42 Q74 50 66 53 Q74 40 70 20 Z" fill="rgba(146,64,14,.28)" />
        <path d="M42 28 Q44 15 60 15 Q76 15 78 28 Q70 20 60 21 Q50 20 42 28 Z" fill="#292524" />
        <path d="M45 34 L56 36 M75 34 L64 36" stroke="#292524" strokeWidth="3" strokeLinecap="round" />
        <ellipse cx="51" cy="38.5" rx="3.6" ry="2.5" fill="#fff7ed" />
        <ellipse cx="69" cy="38.5" rx="3.6" ry="2.5" fill="#fff7ed" />
        <circle cx="51" cy="38.5" r="1.9" fill="#d97706" />
        <circle cx="69" cy="38.5" r="1.9" fill="#d97706" />
        <circle cx="51" cy="38.5" r=".9" fill="#1c0a00" />
        <circle cx="69" cy="38.5" r=".9" fill="#1c0a00" />
        <path d="M60 40 L58.6 45 Q60 46.4 61.6 45" fill="none" stroke="rgba(146,64,14,.8)" strokeWidth="1.7" strokeLinecap="round" />
        <path d="M44 46 Q60 41 76 46 L74 56 Q60 62 46 56 Z" fill={g} stroke="#78350f" strokeWidth="2" strokeLinejoin="round" />
        <path d="M50 50 L70 50 M52 54.5 L68 54.5" stroke="rgba(120,53,15,.85)" strokeWidth="2" strokeLinecap="round" />
        <path d="M60 45 L63 49 L60 53 L57 49 Z" fill={gem} stroke="#fde68a" strokeWidth="1.2" strokeLinejoin="round" />
        {/* coroa alta de gemas */}
        <path d="M40 19 L43 4 L51 14 L60 1.5 L69 14 L77 4 L80 19 Q60 24 40 19 Z" fill={g} stroke="#78350f" strokeWidth="2.2" strokeLinejoin="round" />
        <path d="M40 19 Q60 24 80 19 L80 23 Q60 28 40 23 Z" fill={gd} stroke="#451a03" strokeWidth="1.6" strokeLinejoin="round" />
        <circle cx="43" cy="4" r="2.6" fill={g} stroke="#78350f" strokeWidth="1.4" />
        <circle cx="60" cy="2.6" r="3" fill={g} stroke="#78350f" strokeWidth="1.4" />
        <circle cx="77" cy="4" r="2.6" fill={g} stroke="#78350f" strokeWidth="1.4" />
        <path d="M50 16.5 L53 20 L50 23.5 L47 20 Z" fill="#38bdf8" stroke="#fde68a" strokeWidth="1" />
        <path d="M60 15 L64 19.5 L60 24.5 L56 19.5 Z" fill={gem} stroke="#fde68a" strokeWidth="1.1" />
        <path d="M70 16.5 L73 20 L70 23.5 L67 20 Z" fill="#a78bfa" stroke="#fde68a" strokeWidth="1" />
        {/* brilhos */}
        <path d="M18 34 L20 40 L26 42 L20 44 L18 50 L16 44 L10 42 L16 40 Z" fill="#fef3c7" opacity=".95" />
        <path d="M100 26 L101.6 31 L106.6 32.6 L101.6 34.2 L100 39.2 L98.4 34.2 L93.4 32.6 L98.4 31 Z" fill="#fef3c7" opacity=".9" />
        <path d="M44 56 Q40 74 44 92" fill="none" stroke="rgba(255,255,255,.75)" strokeWidth="3" strokeLinecap="round" />
      </svg>
    );
  }
  if (id === "ninja") {
    // Ninja Yoru, a skin de quem chega no Diamante:
    // roupa preta de ninja com faixa azul de gema na testa
    // (pontas voando do lado), só os olhos bravos aparecendo
    // no capuz, katana atravessada nas costas, faixa azul na
    // cintura, shuriken no peito e a arma azul do Diamante
    // atravessada no corpo, igual às outras skins.
    const halo = `url(#ninjaHalo-${uid})`;
    const gi = `url(#ninjaGi-${uid})`;
    const gem = `url(#ninjaGem-${uid})`;
    return (
      <svg viewBox="0 0 120 140" className={className} aria-hidden="true">
        <defs>
          <radialGradient id={`ninjaHalo-${uid}`} cx=".5" cy=".5" r=".5">
            <stop offset="0" stopColor="rgba(224,242,254,.8)" />
            <stop offset=".55" stopColor="rgba(56,189,248,.35)" />
            <stop offset="1" stopColor="rgba(56,189,248,0)" />
          </radialGradient>
          <linearGradient id={`ninjaGi-${uid}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#2b3550" />
            <stop offset=".5" stopColor="#151b2e" />
            <stop offset="1" stopColor="#070b16" />
          </linearGradient>
          <radialGradient id={`ninjaGem-${uid}`} cx=".35" cy=".3" r=".9">
            <stop offset="0" stopColor="#f0f9ff" />
            <stop offset=".45" stopColor="#38bdf8" />
            <stop offset="1" stopColor="#075985" />
          </radialGradient>
        </defs>
        <circle cx="60" cy="68" r="56" fill={halo} />
        <circle cx="60" cy="68" r="50" fill="none" stroke="rgba(125,211,252,.55)" strokeWidth="1.6" strokeDasharray="3 7" strokeLinecap="round" />
        <ellipse cx="60" cy="133" rx="34" ry="5.5" fill="rgba(0,0,0,.45)" />
        {/* katana atravessada nas costas: cabo em cima do
            ombro direito, lâmina saindo embaixo à esquerda */}
        <path d="M34 116 L88 34" stroke="#0b0f1a" strokeWidth="8" strokeLinecap="round" />
        <path d="M34 116 L88 34" stroke="#cbd5e1" strokeWidth="4.6" strokeLinecap="round" />
        <path d="M38 110 L84 40" stroke="rgba(255,255,255,.85)" strokeWidth="1.6" strokeLinecap="round" />
        <path d="M34 116 L27 126 L40 121 Z" fill="#e2e8f0" stroke="#0b0f1a" strokeWidth="1.6" strokeLinejoin="round" />
        <circle cx="86" cy="37" r="5.4" fill="#0369a1" stroke="#082f49" strokeWidth="1.8" />
        <path d="M88 34 L97 20" stroke="#082f49" strokeWidth="8.5" strokeLinecap="round" />
        <path d="M90.5 30.5 L94.5 24 M93 26.5 L96.5 21.5" stroke="#38bdf8" strokeWidth="2" strokeLinecap="round" />
        {/* pernas pretas com faixas enroladas + botas tabi */}
        <rect x="42" y="92" width="15" height="34" rx="6" fill={gi} stroke="#02040a" strokeWidth="2" />
        <rect x="63" y="92" width="15" height="34" rx="6" fill={gi} stroke="#02040a" strokeWidth="2" />
        <path d="M42 104 L57 100 M42 114 L57 110 M63 104 L78 100 M63 114 L78 110" stroke="#334155" strokeWidth="3.4" />
        <path d="M42 104 L57 100 M63 114 L78 110" stroke="rgba(125,211,252,.5)" strokeWidth="1.2" />
        <rect x="38" y="124" width="21" height="10" rx="4" fill="#0b0f1a" stroke="#02040a" strokeWidth="2" />
        <rect x="61" y="124" width="21" height="10" rx="4" fill="#0b0f1a" stroke="#02040a" strokeWidth="2" />
        <path d="M52 124 L52 134 M75 124 L75 134" stroke="#334155" strokeWidth="2" />
        {/* tronco: quimono preto cruzado com borda azul */}
        <rect x="38" y="52" width="44" height="46" rx="13" fill={gi} stroke="#02040a" strokeWidth="2.4" />
        <path d="M44 54 L72 92 M76 54 L48 92" stroke="#1e293b" strokeWidth="9" strokeLinecap="round" />
        <path d="M44 54 L72 92 M76 54 L48 92" stroke="rgba(56,189,248,.75)" strokeWidth="1.8" strokeLinecap="round" />
        <path d="M42 58 Q40 76 44 90" fill="none" stroke="rgba(255,255,255,.22)" strokeWidth="3" strokeLinecap="round" />
        {/* shuriken prateada no peito */}
        <g transform="translate(46 66)">
          <path d="M0 -7 L2 -2 L7 0 L2 2 L0 7 L-2 2 L-7 0 L-2 -2 Z" fill="#e2e8f0" stroke="#475569" strokeWidth="1.2" strokeLinejoin="round" />
          <circle r="1.6" fill="#0ea5e9" />
        </g>
        {/* faixa azul na cintura, com nó e pontas */}
        <rect x="38" y="90" width="44" height="8" fill="#0369a1" />
        <rect x="38" y="90" width="44" height="2.6" fill="#38bdf8" />
        <circle cx="60" cy="94" r="4.4" fill="#075985" stroke="#082f49" strokeWidth="1.6" />
        <path d="M57 97 Q52 106 54 114 L59 110 Q58 103 60 98 Z M63 97 Q68 106 66 114 L61 110 Q62 103 60 98 Z" fill="#0284c7" stroke="#082f49" strokeWidth="1.4" strokeLinejoin="round" />
        {/* braços de manga preta pra baixo, segurando a arma */}
        <path d="M40 60 Q26 76 34 94" fill="none" stroke="#151b2e" strokeWidth="11" strokeLinecap="round" />
        <path d="M80 60 Q94 76 86 94" fill="none" stroke="#151b2e" strokeWidth="11" strokeLinecap="round" />
        <path d="M33 82 L41 86 M87 82 L79 86" stroke="#334155" strokeWidth="3.2" strokeLinecap="round" />
        <circle cx="40" cy="58" r="8.5" fill="#1e293b" stroke="#02040a" strokeWidth="2" />
        <circle cx="80" cy="58" r="8.5" fill="#1e293b" stroke="#02040a" strokeWidth="2" />
        <path d="M34 54 Q40 50 46 54 M74 54 Q80 50 86 54" fill="none" stroke="#38bdf8" strokeWidth="2" strokeLinecap="round" />
        {/* arma azul do Diamante atravessada no corpo */}
        <g transform="rotate(24 60 84)">
          <rect x="24" y="79" width="58" height="9" rx="4" fill="#16233c" stroke="#38bdf8" strokeWidth="1.8" />
          <rect x="28" y="81.4" width="48" height="2.8" rx="1.4" fill="#38bdf8" />
          <rect x="80" y="81" width="18" height="5" rx="2" fill="#0ea5e9" stroke="#082f49" strokeWidth="1.2" />
          <rect x="48" y="87" width="8" height="13" rx="2" fill="#0b1526" stroke="#0369a1" strokeWidth="1.2" transform="rotate(14 52 88)" />
          <rect x="52" y="73" width="12" height="6" rx="2" fill="#0b1526" stroke="#38bdf8" strokeWidth="1.2" />
          <circle cx="61" cy="76" r="1.8" fill="#bae6fd" />
        </g>
        <circle cx="36" cy="96" r="6" fill="#0b0f1a" stroke="#02040a" strokeWidth="1.6" />
        <circle cx="86" cy="96" r="6" fill="#0b0f1a" stroke="#02040a" strokeWidth="1.6" />
        {/* pontas da faixa da testa voando dos lados */}
        <path d="M42 26 Q26 30 20 48 Q30 44 34 52 Q36 38 44 32 Z" fill="#0284c7" stroke="#082f49" strokeWidth="1.8" strokeLinejoin="round" />
        <path d="M78 26 Q94 30 100 48 Q90 44 86 52 Q84 38 76 32 Z" fill="#0284c7" stroke="#082f49" strokeWidth="1.8" strokeLinejoin="round" />
        {/* cabeça: capuz preto, só os olhos aparecendo */}
        <circle cx="60" cy="34" r="19" fill={gi} stroke="#02040a" strokeWidth="2.4" />
        <path d="M45 22 Q52 15 62 15 M42 30 Q44 20 52 16.5" fill="none" stroke="rgba(255,255,255,.2)" strokeWidth="2.6" strokeLinecap="round" />
        {/* faixa azul na testa com plaquinha e gema */}
        <path d="M41.5 27 Q60 20.5 78.5 27 L78.5 33.5 Q60 27.5 41.5 33.5 Z" fill="#0369a1" stroke="#082f49" strokeWidth="1.8" strokeLinejoin="round" />
        <rect x="50" y="21.5" width="20" height="10" rx="3" fill="#cbd5e1" stroke="#475569" strokeWidth="1.6" />
        <path d="M60 23.2 L63.4 26.5 L60 29.8 L56.6 26.5 Z" fill={gem} stroke="#f0f9ff" strokeWidth="1" strokeLinejoin="round" />
        {/* faixa de pele dos olhos, bem bravos */}
        <path d="M44 36 Q60 32.5 76 36 Q76 43 60 44.5 Q44 43 44 36 Z" fill="#e8b48c" />
        <path d="M46.5 37.5 L56 39.5 M73.5 37.5 L64 39.5" stroke="#1c1410" strokeWidth="3" strokeLinecap="round" />
        <ellipse cx="51.5" cy="40.5" rx="3.4" ry="2.3" fill="#f8fafc" />
        <ellipse cx="68.5" cy="40.5" rx="3.4" ry="2.3" fill="#f8fafc" />
        <circle cx="51.5" cy="40.5" r="1.8" fill="#0284c7" />
        <circle cx="68.5" cy="40.5" r="1.8" fill="#0284c7" />
        <circle cx="51.5" cy="40.5" r=".85" fill="#020617" />
        <circle cx="68.5" cy="40.5" r=".85" fill="#020617" />
        {/* máscara do capuz cobrindo nariz e boca */}
        <path d="M45 44.5 Q60 48 75 44.5 Q74 54 60 55.5 Q46 54 45 44.5 Z" fill="#0d1322" stroke="#02040a" strokeWidth="1.6" strokeLinejoin="round" />
        <path d="M50 49.5 L70 49.5 M52 52.8 L68 52.8" stroke="rgba(125,211,252,.4)" strokeWidth="1.6" strokeLinecap="round" />
        {/* brilhos de diamante */}
        <path d="M16 30 L17.8 36 L23.8 37.8 L17.8 39.6 L16 45.6 L14.2 39.6 L8.2 37.8 L14.2 36 Z" fill="#e0f2fe" opacity=".95" />
        <path d="M102 62 L103.4 66.6 L108 68 L103.4 69.4 L102 74 L100.6 69.4 L96 68 L100.6 66.6 Z" fill="#bae6fd" opacity=".9" />
      </svg>
    );
  }
  if (id === "soldado" || id === "soldado-verde") {
    // Soldado Verde: o mesmo soldado, mas de roupa verde
    // inteira — camiseta, calça camuflada da mata, máscara,
    // luvas e botas verdes. Os dois de capacete militar
    // camuflado: o do Bravo no tom deserto da calça, o do
    // Verde no verde da mata
    const green = id === "soldado-verde";
    const gold = false;
    const skin = gold ? "#facc15" : "#e8b48c";
    const shirt = gold ? "#f5c518" : green ? "#166534" : "#1d1f26";
    const pants = gold ? "#eab308" : green ? "#4d7c0f" : "#dfcfa8";
    const dark = gold ? "#92400e" : green ? "#052e16" : "#050607";
    const helmet = gold ? "#f5c518" : green ? "#2f6b34" : "#a3905f";
    const helmetDark = gold ? "#92400e" : green ? "#1e4d24" : "#6e5c3a";
    const helmetLight = gold ? "#fde68a" : green ? "#65a30d" : "#c8b280";
    const helmetBlotch = gold ? "#b45309" : green ? "#1a3d1e" : "#7c6540";
    return (
      <svg viewBox="0 0 120 140" className={className} aria-hidden="true">
        {gold && (
          <>
            <circle cx="60" cy="66" r="52" fill="rgba(250,204,21,.22)" />
            <circle cx="60" cy="66" r="40" fill="rgba(250,204,21,.18)" />
          </>
        )}
        {/* pernas camufladas + botas */}
        <rect x="42" y="92" width="15" height="34" rx="6" fill={pants} stroke={dark} strokeWidth="2" />
        <rect x="63" y="92" width="15" height="34" rx="6" fill={pants} stroke={dark} strokeWidth="2" />
        <ellipse cx="48" cy="108" rx="5" ry="3.4" fill={gold ? "#b45309" : green ? "#365314" : "#a9713f"} />
        <ellipse cx="71" cy="118" rx="5" ry="3.4" fill={gold ? "#92400e" : green ? "#1a2e05" : "#7c5a33"} />
        <ellipse cx="70" cy="102" rx="4.4" ry="3" fill={gold ? "#fde68a" : green ? "#84cc16" : "#c8a165"} />
        <ellipse cx="47" cy="118" rx="4.2" ry="2.8" fill={green ? "#65a30d" : "none"} />
        <ellipse cx="72" cy="108" rx="4.2" ry="2.8" fill={green ? "#2f4a0c" : "none"} />
        <rect x="38" y="124" width="21" height="10" rx="4" fill={gold ? "#f5c518" : green ? "#365314" : "#b07a45"} stroke={dark} strokeWidth="2" />
        <rect x="61" y="124" width="21" height="10" rx="4" fill={gold ? "#f5c518" : green ? "#365314" : "#b07a45"} stroke={dark} strokeWidth="2" />
        {/* tronco: camiseta + suspensório */}
        <rect x="38" y="52" width="44" height="46" rx="13" fill={shirt} stroke={dark} strokeWidth="2.4" />
        <path d="M46 54 L54 96 M74 54 L66 96" stroke={gold ? "#b45309" : green ? "#365314" : "#a06a35"} strokeWidth="5" strokeLinecap="round" />
        <rect x="38" y="90" width="44" height="8" fill={gold ? "#92400e" : green ? "#365314" : "#9a6a38"} />
        <rect x="55" y="90" width="10" height="8" rx="2" fill={gold ? "#fde68a" : green ? "#a3e635" : "#3a3f47"} />
        {/* braços */}
        <path d="M40 60 Q26 76 34 94" fill="none" stroke={skin} strokeWidth="11" strokeLinecap="round" />
        <path d="M80 60 Q94 76 86 94" fill="none" stroke={skin} strokeWidth="11" strokeLinecap="round" />
        <circle cx="40" cy="58" r="8.5" fill={shirt} stroke={dark} strokeWidth="2" />
        <circle cx="80" cy="58" r="8.5" fill={shirt} stroke={dark} strokeWidth="2" />
        {/* fuzil atravessado */}
        <g transform="rotate(24 60 84)">
          <rect x="24" y="79" width="58" height="9" rx="4" fill={gold ? "#eab308" : "#22262e"} stroke={dark} strokeWidth="1.6" />
          <rect x="80" y="81" width="18" height="5" rx="2" fill={gold ? "#facc15" : "#39404d"} />
          <rect x="48" y="87" width="8" height="13" rx="2" fill={gold ? "#b45309" : "#161a20"} transform="rotate(14 52 88)" />
          <rect x="52" y="73" width="12" height="6" rx="2" fill={gold ? "#b45309" : "#161a20"} />
        </g>
        <circle cx="36" cy="96" r="6" fill={gold ? "#eab308" : green ? "#14532d" : "#141519"} stroke={dark} strokeWidth="1.6" />
        <circle cx="86" cy="96" r="6" fill={gold ? "#eab308" : green ? "#14532d" : "#141519"} stroke={dark} strokeWidth="1.6" />
        {/* cabeça: capacete militar camuflado com aba e
            jugular, olhos e máscara embaixo */}
        <circle cx="60" cy="34" r="19" fill={skin} stroke={dark} strokeWidth="2.4" />
        {/* jugular do capacete descendo pro queixo */}
        <path
          d="M40 36 Q43 50 53 55 M80 36 Q77 50 67 55"
          fill="none"
          stroke={helmetDark}
          strokeWidth="3.2"
          strokeLinecap="round"
        />
        <rect x="44" y="43" width="32" height="13" rx="6.5" fill={gold ? "#f59e0b" : green ? "#14532d" : "#101114"} />
        {/* casco do capacete com manchas camufladas */}
        <path
          d="M38.5 30 Q37 8 60 7 Q83 8 81.5 30 Q60 23.5 38.5 30 Z"
          fill={helmet}
          stroke={dark}
          strokeWidth="2.4"
          strokeLinejoin="round"
        />
        <ellipse cx="48" cy="16.5" rx="7" ry="4" fill={helmetBlotch} transform="rotate(-18 48 16.5)" />
        <ellipse cx="70.5" cy="14" rx="6" ry="3.5" fill={helmetLight} transform="rotate(14 70.5 14)" />
        <ellipse cx="62" cy="21.5" rx="7.5" ry="3.4" fill={helmetBlotch} transform="rotate(-6 62 21.5)" />
        <ellipse cx="43.5" cy="24.5" rx="4.4" ry="2.7" fill={helmetLight} transform="rotate(-24 43.5 24.5)" />
        <ellipse cx="76" cy="22.5" rx="4.2" ry="2.6" fill={helmetBlotch} transform="rotate(20 76 22.5)" />
        {/* costura do meio + brilho no casco */}
        <path d="M60 7.6 Q58.4 15 60 23" fill="none" stroke={helmetDark} strokeWidth="2" opacity=".65" />
        <path
          d="M45.5 21.5 Q47.5 12 56 9.6"
          fill="none"
          stroke="rgba(255,255,255,.4)"
          strokeWidth="3.4"
          strokeLinecap="round"
        />
        {/* aba do capacete */}
        <ellipse cx="60" cy="29.5" rx="25.5" ry="5.2" fill={helmetDark} stroke={dark} strokeWidth="2" />
        <path
          d="M41 27.6 Q60 23.4 79 27.6"
          fill="none"
          stroke={helmetLight}
          strokeWidth="1.8"
          opacity=".75"
          strokeLinecap="round"
        />
        {/* protetores laterais sobre as orelhas */}
        <rect x="36.4" y="27" width="7.4" height="11.5" rx="3.4" fill={helmetDark} stroke={dark} strokeWidth="1.8" />
        <rect x="76.2" y="27" width="7.4" height="11.5" rx="3.4" fill={helmetDark} stroke={dark} strokeWidth="1.8" />
        <circle cx="52" cy="39" r="2.6" fill="#1c1410" />
        <circle cx="68" cy="39" r="2.6" fill="#1c1410" />
        <path d="M46 35.8 L57 37.6 M74 35.8 L63 37.6" stroke={dark} strokeWidth="2.6" strokeLinecap="round" />
        {gold && (
          <g>
            <path
              d="M42 20 L46 6 L54 16 L60 3 L66 16 L74 6 L78 20 Z"
              fill="#facc15"
              stroke="#92400e"
              strokeWidth="2"
              strokeLinejoin="round"
            />
            <circle cx="52" cy="15" r="2.6" fill="#38bdf8" />
            <circle cx="60" cy="12" r="2.8" fill="#f472b6" />
            <circle cx="68" cy="15" r="2.6" fill="#a78bfa" />
          </g>
        )}
      </svg>
    );
  }
  if (id === "raposa") {
    // Raposa Brava: laranjinha de focinho e bochecha brancos,
    // orelha pontuda de ponta escura e rabo bem peludo com a
    // ponta branca aparecendo do lado do corpo.
    return (
      <svg viewBox="0 0 120 140" className={className} aria-hidden="true">
        {/* rabo peludo do lado, com a ponta branca */}
        <path
          d="M82 122 Q114 116 110 78 Q108 58 94 52 Q104 82 88 104 Q80 114 82 122 Z"
          fill="#ea580c"
          stroke="#7c2d12"
          strokeWidth="2.4"
          strokeLinejoin="round"
        />
        <path
          d="M110 78 Q108 58 94 52 Q100 66 99 82 Q105 82 110 78 Z"
          fill="#fff7ed"
          stroke="#7c2d12"
          strokeWidth="2"
          strokeLinejoin="round"
        />
        {/* corpinho laranja com barriga branca */}
        <ellipse cx="58" cy="104" rx="27" ry="29" fill="#f97316" stroke="#7c2d12" strokeWidth="2.4" />
        <ellipse cx="58" cy="111" rx="16" ry="19" fill="#fff7ed" />
        {/* patinhas de baixo escuras, igual à raposa de verdade */}
        <ellipse cx="40" cy="131" rx="11" ry="6.5" fill="#292524" stroke="#0c0a09" strokeWidth="2" />
        <ellipse cx="76" cy="131" rx="11" ry="6.5" fill="#292524" stroke="#0c0a09" strokeWidth="2" />
        <path d="M36 128 v5 M43 128 v5 M72 128 v5 M79 128 v5" stroke="rgba(255,255,255,.35)" strokeWidth="1.6" strokeLinecap="round" />
        {/* braços pra baixo segurando a arma, patinha escura */}
        <AnimalArms cx={58} arm="#f97316" outline="#7c2d12" paw="#292524" />
        {/* coleirinha verde-azulada com sininho */}
        <path d="M40 78 Q58 88 76 78" fill="none" stroke="#0f766e" strokeWidth="5" strokeLinecap="round" />
        <circle cx="58" cy="85" r="4.6" fill="#facc15" stroke="#92400e" strokeWidth="1.4" />
        {/* orelhas pontudas de ponta escura */}
        <path d="M28 40 L20 6 L52 22 Z" fill="#f97316" stroke="#7c2d12" strokeWidth="2.4" strokeLinejoin="round" />
        <path d="M88 40 L96 6 L64 22 Z" fill="#f97316" stroke="#7c2d12" strokeWidth="2.4" strokeLinejoin="round" />
        <path d="M20 6 L27 20 L35 14 Z" fill="#292524" />
        <path d="M96 6 L89 20 L81 14 Z" fill="#292524" />
        <path d="M31 33 L27 16 L45 24 Z" fill="#ffedd5" />
        <path d="M85 33 L89 16 L71 24 Z" fill="#ffedd5" />
        {/* cabecinha laranja com bochecha e focinho brancos */}
        <ellipse cx="58" cy="52" rx="35" ry="31" fill="#f97316" stroke="#7c2d12" strokeWidth="2.4" />
        <path d="M25 58 L14 66 L27 70 Z M91 58 L102 66 L89 70 Z" fill="#fff7ed" stroke="#7c2d12" strokeWidth="1.8" strokeLinejoin="round" />
        <path d="M30 62 Q58 48 86 62 Q84 82 58 84 Q32 82 30 62 Z" fill="#fff7ed" />
        <ellipse cx="44" cy="36" rx="13" ry="7" fill="rgba(255,255,255,.28)" transform="rotate(-18 44 36)" />
        {/* olhos âmbar bem espertos, sobrancelha de brava */}
        <ellipse cx="43" cy="51" rx="8.2" ry="9.2" fill="#f59e0b" stroke="#7c2d12" strokeWidth="1.6" />
        <ellipse cx="73" cy="51" rx="8.2" ry="9.2" fill="#f59e0b" stroke="#7c2d12" strokeWidth="1.6" />
        <ellipse cx="43" cy="51" rx="2.2" ry="6.6" fill="#0b0b0d" />
        <ellipse cx="73" cy="51" rx="2.2" ry="6.6" fill="#0b0b0d" />
        <circle cx="40" cy="46" r="1.8" fill="rgba(255,255,255,.95)" />
        <circle cx="70" cy="46" r="1.8" fill="rgba(255,255,255,.95)" />
        <path d="M33 39 L52 44 M83 39 L64 44" stroke="#7c2d12" strokeWidth="3.4" strokeLinecap="round" />
        {/* focinho: nariz preto e boquinha esperta */}
        <path d="M52 66 h12 l-6 7 Z" fill="#17181d" stroke="#0c0a09" strokeWidth="1.2" strokeLinejoin="round" />
        <path d="M58 73 q0 4 -5 4.5 M58 73 q0 4 5 4.5" fill="none" stroke="rgba(41,37,36,.65)" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
    );
  }
  if (id === "robo") {
    // Robô Neon: metal cinza-azulado, visor escuro com olhos
    // ciano brilhando, anteninha com bolinha de luz, núcleo
    // aceso no peito e detalhe neon nos pés e nos ombros.
    const metal = `url(#metal-${uid})`;
    return (
      <svg viewBox="0 0 120 140" className={className} aria-hidden="true">
        <defs>
          <linearGradient id={`metal-${uid}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#e2e8f0" />
            <stop offset=".45" stopColor="#94a3b8" />
            <stop offset="1" stopColor="#475569" />
          </linearGradient>
          <radialGradient id={`core-${uid}`} cx=".4" cy=".35" r=".9">
            <stop offset="0" stopColor="#ecfeff" />
            <stop offset=".45" stopColor="#22d3ee" />
            <stop offset="1" stopColor="#0369a1" />
          </radialGradient>
        </defs>
        <ellipse cx="60" cy="134" rx="32" ry="5" fill="rgba(0,0,0,.4)" />
        {/* perninhas e pés de metal com faixa neon */}
        <rect x="42" y="108" width="13" height="18" rx="5" fill={metal} stroke="#1e293b" strokeWidth="2" />
        <rect x="65" y="108" width="13" height="18" rx="5" fill={metal} stroke="#1e293b" strokeWidth="2" />
        <rect x="36" y="124" width="24" height="11" rx="5" fill="#1e293b" stroke="#0f172a" strokeWidth="2" />
        <rect x="60" y="124" width="24" height="11" rx="5" fill="#1e293b" stroke="#0f172a" strokeWidth="2" />
        <rect x="39" y="128" width="18" height="3" rx="1.5" fill="#22d3ee" />
        <rect x="63" y="128" width="18" height="3" rx="1.5" fill="#22d3ee" />
        {/* bracinhos articulados */}
        <path d="M38 82 Q24 92 28 108" fill="none" stroke="#1e293b" strokeWidth="14" strokeLinecap="round" />
        <path d="M38 82 Q24 92 28 108" fill="none" stroke="#94a3b8" strokeWidth="10" strokeLinecap="round" />
        <path d="M82 82 Q96 92 92 108" fill="none" stroke="#1e293b" strokeWidth="14" strokeLinecap="round" />
        <path d="M82 82 Q96 92 92 108" fill="none" stroke="#94a3b8" strokeWidth="10" strokeLinecap="round" />
        <circle cx="29" cy="111" r="7" fill={metal} stroke="#1e293b" strokeWidth="2" />
        <circle cx="91" cy="111" r="7" fill={metal} stroke="#1e293b" strokeWidth="2" />
        <path d="M25 111 h8 M87 111 h8" stroke="#22d3ee" strokeWidth="2.4" strokeLinecap="round" />
        {/* corpo de metal com núcleo neon no peito */}
        <rect x="34" y="74" width="52" height="42" rx="14" fill={metal} stroke="#1e293b" strokeWidth="2.4" />
        <rect x="34" y="74" width="52" height="12" rx="6" fill="rgba(255,255,255,.35)" />
        <circle cx="60" cy="94" r="11" fill="#0f172a" stroke="#22d3ee" strokeWidth="2" />
        <circle cx="60" cy="94" r="7" fill={`url(#core-${uid})`} />
        <circle cx="57.5" cy="91.5" r="2" fill="rgba(255,255,255,.95)" />
        <path d="M42 108 h10 M68 108 h10" stroke="rgba(15,23,42,.55)" strokeWidth="3" strokeLinecap="round" />
        <circle cx="43" cy="82" r="2.6" fill="#f472b6" />
        <circle cx="77" cy="82" r="2.6" fill="#facc15" />
        {/* ombreiras com luzinha */}
        <circle cx="35" cy="78" r="10" fill={metal} stroke="#1e293b" strokeWidth="2.2" />
        <circle cx="85" cy="78" r="10" fill={metal} stroke="#1e293b" strokeWidth="2.2" />
        <circle cx="35" cy="78" r="3.4" fill="#22d3ee" />
        <circle cx="85" cy="78" r="3.4" fill="#22d3ee" />
        {/* arminha ciano/neon atravessada no corpo, nas
            mãozinhas de metal — combina com as luzes dele */}
        <g transform="rotate(20 60 104)">
          <rect x="30" y="99" width="52" height="9" rx="4" fill="#164e63" stroke="#22d3ee" strokeWidth="2" />
          <rect x="34" y="101" width="42" height="2.6" rx="1.3" fill="#67e8f9" />
          <rect x="80" y="100.5" width="15" height="6" rx="2.5" fill="#0e7490" stroke="#22d3ee" strokeWidth="1.6" />
          <rect x="92" y="99.5" width="4" height="8" rx="1.6" fill="#a5f3fc" />
          <rect x="50" y="107" width="8" height="12" rx="2" fill="#155e75" stroke="#22d3ee" strokeWidth="1.4" transform="rotate(14 54 108)" />
          <rect x="54" y="93" width="11" height="6" rx="2" fill="#164e63" stroke="#22d3ee" strokeWidth="1.4" />
          <circle cx="62" cy="96" r="1.8" fill="#ecfeff" />
        </g>
        <circle cx="37" cy="96" r="6.4" fill={metal} stroke="#1e293b" strokeWidth="2" />
        <circle cx="85" cy="112" r="6.4" fill={metal} stroke="#1e293b" strokeWidth="2" />
        <path d="M33.5 96 h7 M81.5 112 h7" stroke="#22d3ee" strokeWidth="2.2" strokeLinecap="round" />
        {/* pescoço */}
        <rect x="52" y="66" width="16" height="10" rx="3" fill="#475569" stroke="#1e293b" strokeWidth="1.8" />
        <path d="M52 70 h16" stroke="#22d3ee" strokeWidth="2" />
        {/* anteninha com bolinha de luz */}
        <path d="M60 22 Q60 12 68 8" fill="none" stroke="#475569" strokeWidth="4" strokeLinecap="round" />
        <circle cx="70" cy="8" r="9" fill="rgba(34,211,238,.3)" />
        <circle cx="70" cy="8" r="5" fill="#22d3ee" stroke="#0369a1" strokeWidth="1.6" />
        <circle cx="68.4" cy="6.4" r="1.6" fill="#ecfeff" />
        {/* tampinhas de ouvido de metal */}
        <circle cx="25" cy="46" r="8" fill={metal} stroke="#1e293b" strokeWidth="2.2" />
        <circle cx="95" cy="46" r="8" fill={metal} stroke="#1e293b" strokeWidth="2.2" />
        <circle cx="25" cy="46" r="3.2" fill="#22d3ee" />
        <circle cx="95" cy="46" r="3.2" fill="#22d3ee" />
        {/* cabecinha quadrada de metal com visor neon */}
        <rect x="28" y="20" width="64" height="50" rx="16" fill={metal} stroke="#1e293b" strokeWidth="2.6" />
        <rect x="28" y="20" width="64" height="14" rx="7" fill="rgba(255,255,255,.4)" />
        <rect x="36" y="34" width="48" height="24" rx="12" fill="#0b1220" stroke="#22d3ee" strokeWidth="2" />
        <rect x="44" y="42" width="10" height="8" rx="4" fill="#22d3ee" />
        <rect x="66" y="42" width="10" height="8" rx="4" fill="#22d3ee" />
        <circle cx="47" cy="44.5" r="1.6" fill="#ecfeff" />
        <circle cx="69" cy="44.5" r="1.6" fill="#ecfeff" />
        {/* boquinha de gradezinha */}
        <path d="M50 63 h20 M54 60.5 v5 M60 60.5 v5 M66 60.5 v5" stroke="rgba(15,23,42,.65)" strokeWidth="2.2" strokeLinecap="round" />
        <circle cx="38" cy="27" r="2" fill="rgba(15,23,42,.5)" />
        <circle cx="82" cy="27" r="2" fill="rgba(15,23,42,.5)" />
      </svg>
    );
  }
  const panda = id === "panda";
  const white = id === "gata-branca";
  const fur = panda || white ? "#f8fafc" : "#17181d";
  const furDark = panda ? "#17181d" : white ? "#94a3b8" : "#050607";
  const belly = panda ? "#ffffff" : white ? "#fff1f2" : "#26282f";
  const eye = panda ? "#17181d" : white ? "#38bdf8" : "#facc15";
  // braço do gatinho preto um tiquinho mais claro que o corpo,
  // pra aparecer contra o fundo escuro do cartão
  const arm = panda ? "#17181d" : white ? fur : "#2b2e36";
  return (
    <svg viewBox="0 0 120 140" className={className} aria-hidden="true">
      {/* rabinho do lado */}
      {!panda && (
        <path
          d="M84 118 Q108 112 104 88"
          fill="none"
          stroke={fur}
          strokeWidth="11"
          strokeLinecap="round"
        />
      )}
      {/* corpinho */}
      <ellipse cx="60" cy="104" rx="27" ry="29" fill={fur} stroke={furDark} strokeWidth="2.4" />
      <ellipse cx="60" cy="110" rx="16" ry="19" fill={belly} />
      {/* patinhas de baixo */}
      <ellipse cx="42" cy="131" rx="11" ry="6.5" fill={panda ? "#17181d" : fur} stroke={furDark} strokeWidth="2" />
      <ellipse cx="78" cy="131" rx="11" ry="6.5" fill={panda ? "#17181d" : fur} stroke={furDark} strokeWidth="2" />
      <path
        d="M38 128 v5 M45 128 v5 M74 128 v5 M81 128 v5"
        stroke={panda || white ? "rgba(15,23,42,.35)" : "rgba(255,255,255,.3)"}
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      {/* braços pra baixo segurando a arma, igual ao soldado;
          no Gatinho Preto a arma leva contorno claro/metalizado
          pra não sumir no pelo preto */}
      {panda || white ? (
        <AnimalArms cx={60} arm={arm} outline={furDark} paw={arm} />
      ) : (
        <AnimalArms
          cx={60}
          arm={arm}
          outline={furDark}
          paw={arm}
          gunBody="#3f4756"
          gunStroke="#cbd5e1"
          gunLight="#e2e8f0"
          gunDark="#232833"
        />
      )}
      {/* coleirinha com sininho */}
      <path
        d="M42 78 Q60 88 78 78"
        fill="none"
        stroke={white ? "#ec4899" : panda ? "#0284c7" : "#dc2626"}
        strokeWidth="5"
        strokeLinecap="round"
      />
      <circle cx="60" cy="85" r="4.6" fill="#facc15" stroke="#92400e" strokeWidth="1.4" />
      {/* orelhas */}
      {panda ? (
        <>
          <circle cx="32" cy="24" r="13" fill="#17181d" />
          <circle cx="88" cy="24" r="13" fill="#17181d" />
          <circle cx="32" cy="24" r="5.5" fill="#33363f" />
          <circle cx="88" cy="24" r="5.5" fill="#33363f" />
        </>
      ) : (
        <>
          <path d="M30 38 L24 8 L52 22 Z" fill={fur} stroke={furDark} strokeWidth="2.4" strokeLinejoin="round" />
          <path d="M90 38 L96 8 L68 22 Z" fill={fur} stroke={furDark} strokeWidth="2.4" strokeLinejoin="round" />
          <path d="M33 32 L29.5 16 L46 24 Z" fill="#f9a8c9" />
          <path d="M87 32 L90.5 16 L74 24 Z" fill="#f9a8c9" />
        </>
      )}
      {/* cabecinha grande */}
      <ellipse cx="60" cy="52" rx="35" ry="31" fill={fur} stroke={furDark} strokeWidth="2.4" />
      {!panda && !white && (
        <ellipse cx="46" cy="36" rx="13" ry="7" fill="rgba(255,255,255,.14)" transform="rotate(-18 46 36)" />
      )}
      {white && <ellipse cx="82" cy="36" rx="10" ry="7" fill="#e2e8f0" transform="rotate(16 82 36)" />}
      {panda ? (
        <>
          <ellipse cx="45" cy="50" rx="9" ry="12" fill="#17181d" transform="rotate(18 45 50)" />
          <ellipse cx="75" cy="50" rx="9" ry="12" fill="#17181d" transform="rotate(-18 75 50)" />
          <circle cx="46" cy="49" r="4" fill="#ffffff" />
          <circle cx="74" cy="49" r="4" fill="#ffffff" />
          <circle cx="46.8" cy="49" r="2.2" fill={eye} />
          <circle cx="73.2" cy="49" r="2.2" fill={eye} />
        </>
      ) : (
        <>
          {/* olhos grandes e bravos, iguais aos da foto */}
          <ellipse cx="45" cy="52" rx="8.6" ry="9.6" fill={eye} stroke={furDark} strokeWidth="1.6" />
          <ellipse cx="75" cy="52" rx="8.6" ry="9.6" fill={eye} stroke={furDark} strokeWidth="1.6" />
          <ellipse cx="45" cy="52" rx="2.2" ry="7" fill="#0b0b0d" />
          <ellipse cx="75" cy="52" rx="2.2" ry="7" fill="#0b0b0d" />
          <circle cx="42" cy="47" r="1.8" fill="rgba(255,255,255,.9)" />
          <circle cx="72" cy="47" r="1.8" fill="rgba(255,255,255,.9)" />
          <path
            d="M35 40 L54 45 M85 40 L66 45"
            stroke={white ? "#94a3b8" : "#050607"}
            strokeWidth="3.4"
            strokeLinecap="round"
          />
          {/* bigodinhos */}
          <path
            d="M30 64 L14 60 M30 69 L15 71 M90 64 L106 60 M90 69 L105 71"
            stroke={white ? "rgba(100,116,139,.7)" : "rgba(255,255,255,.5)"}
            strokeWidth="1.8"
            strokeLinecap="round"
          />
        </>
      )}
      {/* narizinho rosa + boquinha */}
      <path d="M55.5 64 h9 l-4.5 5.5 Z" fill="#f472b6" stroke="#be185d" strokeWidth="1.2" strokeLinejoin="round" />
      <path
        d="M60 69.5 q0 4 -5 4.5 M60 69.5 q0 4 5 4.5"
        fill="none"
        stroke={panda || white ? "rgba(15,23,42,.6)" : "rgba(255,255,255,.45)"}
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      {white && (
        <g>
          <path d="M88 14 L76 6 L78 20 Z" fill="#ec4899" stroke="#be185d" strokeWidth="1.6" strokeLinejoin="round" />
          <path d="M88 14 L100 6 L98 20 Z" fill="#ec4899" stroke="#be185d" strokeWidth="1.6" strokeLinejoin="round" />
          <circle cx="88" cy="14" r="4" fill="#f472b6" stroke="#be185d" strokeWidth="1.6" />
        </g>
      )}
    </svg>
  );
}


// Ícones do lobby em SVG de traço limpo (sem emoji no menu
// principal): mesmo peso de linha em todos, cor herdada do botão.
type LobbyIconName =
  | "trofeu"
  | "jogador"
  | "camisa"
  | "robo"
  | "dois"
  | "globo"
  | "escudo"
  | "estrela"
  | "play"
  | "ajustes"
  | "raio"
  | "chave"
  | "alerta"
  | "ancora"
  | "check"
  | "engrenagem"
  | "gema"
  | "cadeado"
  | "musica"
  | "controle"
  | "atualizar"
  | "trocar"
  | "sair"
  | "copiar"
  | "expandir"
  | "fechar"
  | "joystick"
  | "mira"
  | "cura"
  | "granada";

function LobbyIcon({
  name,
  className = "",
}: {
  name: LobbyIconName;
  className?: string;
}) {
  const paths: Record<LobbyIconName, ReactNode> = {
    trofeu: (
      <>
        <path d="M7 4h10v5.5a5 5 0 0 1-10 0z" />
        <path d="M7 5.5H4.6a2.6 2.6 0 0 0 2.7 4.5" />
        <path d="M17 5.5h2.4a2.6 2.6 0 0 1-2.7 4.5" />
        <path d="M12 14.5V18" />
        <path d="M8.5 21h7" />
        <path d="M10 18h4l.6 3H9.4z" />
      </>
    ),
    jogador: (
      <>
        <circle cx="12" cy="8" r="4" />
        <path d="M4.5 20.5c.8-3.8 3.7-5.8 7.5-5.8s6.7 2 7.5 5.8" />
      </>
    ),
    camisa: (
      <path d="M8.5 4 3.5 7.8 6 11l2-1.2V20h8V9.8l2 1.2 2.5-3.2L15.5 4a3.8 3.8 0 0 1-7 0z" />
    ),
    robo: (
      <>
        <rect x="5" y="9" width="14" height="10" rx="2.5" />
        <path d="M12 9V5.5" />
        <circle cx="12" cy="4" r="1.3" />
        <circle cx="9.3" cy="13.8" r="1.05" fill="currentColor" stroke="none" />
        <circle cx="14.7" cy="13.8" r="1.05" fill="currentColor" stroke="none" />
        <path d="M9.5 16.8h5" />
      </>
    ),
    dois: (
      <>
        <circle cx="9" cy="8.2" r="3.4" />
        <path d="M3 20c.6-3.5 3-5.3 6-5.3s5.4 1.8 6 5.3" />
        <path d="M15.8 5.4a3.4 3.4 0 0 1 0 5.8" />
        <path d="M17.6 15c1.9.7 3.1 2.3 3.5 5" />
      </>
    ),
    globo: (
      <>
        <circle cx="12" cy="12" r="8.8" />
        <path d="M3.2 12h17.6" />
        <path d="M12 3.2c2.6 2.5 3.9 5.5 3.9 8.8s-1.3 6.3-3.9 8.8c-2.6-2.5-3.9-5.5-3.9-8.8s1.3-6.3 3.9-8.8z" />
      </>
    ),
    escudo: (
      <>
        <path d="M12 3l7 2.8v6c0 4.4-2.9 7.4-7 9.2-4.1-1.8-7-4.8-7-9.2v-6z" />
        <path d="M9 11.8l2.1 2.1 3.9-4" />
      </>
    ),
    // estrela cheia (referência do dono pros pontos): preenchida
    // na cor do lugar onde aparece, sem traço vazado
    estrela: (
      <path
        d="M12 3.6l2.6 5.3 5.8.8-4.2 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8L3.6 9.7l5.8-.8z"
        fill="currentColor"
        stroke="none"
      />
    ),
    play: <path d="M7.5 4.8v14.4L19 12z" fill="currentColor" stroke="none" />,
    ajustes: (
      <>
        <path d="M4 8h9.5" />
        <circle cx="16.5" cy="8" r="2.2" />
        <path d="M18.7 8H20" />
        <path d="M4 16h3.5" />
        <circle cx="10.5" cy="16" r="2.2" />
        <path d="M12.7 16H20" />
      </>
    ),
    raio: <path d="M13 2.5 4.5 13.5H10L9 21.5l8.5-11H12z" />,
    chave: (
      <path d="M14.8 6.2a4.6 4.6 0 0 0-6.1 6.1L3 18l3 3 5.7-5.7a4.6 4.6 0 0 0 6.1-6.1L14 13l-3-3z" />
    ),
    alerta: (
      <>
        <path d="M12 3.5 2.8 20h18.4z" />
        <path d="M12 10v4.6" />
        <circle cx="12" cy="17.4" r="0.9" fill="currentColor" stroke="none" />
      </>
    ),
    ancora: (
      <>
        <circle cx="12" cy="5" r="2.4" />
        <path d="M12 7.4V21" />
        <path d="M7.5 10.5h9" />
        <path d="M4.5 14.5c.6 4 3.6 6.5 7.5 6.5s6.9-2.5 7.5-6.5" />
        <path d="M4.5 14.5 3 17.8M4.5 14.5l3.4.6M19.5 14.5 21 17.8M19.5 14.5l-3.4.6" />
      </>
    ),
    check: <path d="M4.5 12.5 9.8 17.8 19.5 6.5" />,
    engrenagem: (
      <>
        <circle cx="12" cy="12" r="3.4" />
        <path d="M12 2.8v3M12 18.2v3M2.8 12h3M18.2 12h3M5.5 5.5l2.1 2.1M16.4 16.4l2.1 2.1M18.5 5.5l-2.1 2.1M7.6 16.4l-2.1 2.1" />
      </>
    ),
    gema: (
      <>
        <path d="M12 3.2 19 10l-7 10.8L5 10z" />
        <path d="M5 10h14M12 3.2 8.8 10l3.2 10.8L15.2 10z" />
      </>
    ),
    cadeado: (
      <>
        <rect x="5" y="10.5" width="14" height="9.5" rx="1.6" />
        <path d="M8.5 10.5V7.8a3.5 3.5 0 0 1 7 0v2.7" />
        <circle cx="12" cy="15.2" r="1.15" fill="currentColor" stroke="none" />
      </>
    ),
    musica: (
      <>
        <path d="M9 18.2V6l10-2v11.2" />
        <circle cx="6.4" cy="18.2" r="2.6" />
        <circle cx="16.4" cy="15.2" r="2.6" />
      </>
    ),
    controle: (
      <>
        <path d="M7.2 8h9.6a5 5 0 0 1 4.9 6.1l-.7 2.4a2.7 2.7 0 0 1-4.6 1.2L14.6 16H9.4l-1.8 1.7A2.7 2.7 0 0 1 3 16.5l-.7-2.4A5 5 0 0 1 7.2 8z" />
        <path d="M7.5 11.2v3M6 12.7h3" />
        <circle cx="16" cy="11.4" r="0.95" fill="currentColor" stroke="none" />
        <circle cx="18.3" cy="13.7" r="0.95" fill="currentColor" stroke="none" />
      </>
    ),
    atualizar: (
      <>
        <path d="M20 12a8 8 0 1 1-2.3-5.6" />
        <path d="M20.2 3.8v4.4h-4.4" />
      </>
    ),
    trocar: (
      <>
        <circle cx="9" cy="8" r="3.4" />
        <path d="M3.2 19.6c.7-3.2 3-4.9 5.8-4.9 1.5 0 2.8.5 3.9 1.5" />
        <path d="M15.5 4.8h5.2M18.6 2.7l2.1 2.1-2.1 2.1" />
        <path d="M20.7 11.2h-5.2M17.6 9.1l-2.1 2.1 2.1 2.1" />
      </>
    ),
    sair: (
      <>
        <path d="M14 4h4.5a1.5 1.5 0 0 1 1.5 1.5v13A1.5 1.5 0 0 1 18.5 20H14" />
        <path d="M10.5 16.5 15 12l-4.5-4.5" />
        <path d="M15 12H3.5" />
      </>
    ),
    copiar: (
      <>
        <rect x="8.5" y="8.5" width="11" height="12" rx="1.6" />
        <path d="M15.5 8.5v-3a1.5 1.5 0 0 0-1.5-1.5H6A1.5 1.5 0 0 0 4.5 5.5v9A1.5 1.5 0 0 0 6 16h2.5" />
      </>
    ),
    expandir: (
      <>
        <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
      </>
    ),
    fechar: (
      <>
        <path d="M5.5 5.5l13 13M18.5 5.5l-13 13" />
      </>
    ),
    joystick: (
      <>
        <path d="M12 14.5V8" />
        <circle cx="12" cy="5.6" r="2.7" />
        <path d="M3.8 20.5h16.4l-2.1-5a2 2 0 0 0-1.8-1.2H7.7a2 2 0 0 0-1.8 1.2z" />
      </>
    ),
    mira: (
      <>
        <circle cx="12" cy="12" r="6.8" />
        <path d="M12 2.8v4M12 17.2v4M2.8 12h4M17.2 12h4" />
        <circle cx="12" cy="12" r="1.1" fill="currentColor" stroke="none" />
      </>
    ),
    cura: <path d="M9.2 3.8h5.6v5.4h5.4v5.6h-5.4v5.4H9.2v-5.4H3.8V9.2h5.4z" />,
    granada: (
      <>
        <circle cx="10.8" cy="15.2" r="6.3" />
        <path d="M13.8 10.2 16 7.8" />
        <path d="M14.6 5h5M17.1 5v3.4" />
        <path d="M5.6 12.6h10.4M5.6 17.8h10.4" />
      </>
    ),
  };
  return (
    <svg
      className={`lobby-icon ${className}`}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {paths[name]}
    </svg>
  );
}

// Linha de jogador na tela Amigos (resultado da busca,
// pedido recebido/enviado e amigo): foto pública ou inicial,
// nome com selo se tiver, patente, nível e ID — sem emoji.
// Tocar no jogador abre o perfil dele (com o ID e copiar,
// v220); os botões de ação ficam fora desse toque.
function FriendRow({
  card,
  onOpenProfile,
  children,
}: {
  card: FriendCard;
  onOpenProfile?: (card: FriendCard) => void;
  children?: ReactNode;
}) {
  const rank = rankOf(card.points);
  // servidor manda só o Nv. público, sem XP do outro (v221)
  const lvl = { level: card.level };
  const main = (
    <>
      <span className="friend-avatar" aria-hidden="true">
        {card.avatarUrl ? (
          <img src={card.avatarUrl} alt="" />
        ) : (
          <span>{(card.name.trim()[0] ?? "?").toUpperCase()}</span>
        )}
      </span>
      <span className="friend-main">
        <b className="friend-name">
          {card.verified && <VerifiedBadge />}
          <span>{card.name}</span>
        </b>
        <small className="friend-sub">
          <RankEmblem name={rank.name} pips={rank.divIdx + 1} />
          {card.rank} · Nv. {lvl.level} · ID {card.playerId}
        </small>
      </span>
    </>
  );
  return (
    <li className="friend-row">
      {onOpenProfile ? (
        <button
          type="button"
          className="friend-open"
          aria-label={`Ver o perfil de ${card.name}: ${card.rank}, Nv. ${lvl.level}, ID ${card.playerId}. Toca pra abrir.`}
          onClick={() => onOpenProfile(card)}
        >
          {main}
        </button>
      ) : (
        main
      )}
      {children}
    </li>
  );
}

// Silhueta limpa de cada arma (grade da Ranqueada BR):
// desenho próprio em vetor, uma forma reconhecível por arma
// — AK com carregador curvo, escopeta com pump, P40 compacta
// de carregador reto, MP5 fina, P90 bullpup e Thompson com
// tambor redondo. Só ícone: dano/tiro continuam no game.ts.
function WeaponSilhouette({ id }: { id: WeaponId }) {
  const shapes: Record<WeaponId, ReactNode> = {
    fuzil: (
      <>
        <path d="M3 15h13l3-2h17l2 2h24l1 3H40l-2 4h-7l-2-4H17l-3 5H8l3-5H3z" />
        <path d="M63 14h27v3H63zM84 10h3v5h-3zM38 9h9l1 4H37z" />
        <path d="M34 22h7l3 10h-7zM22 22h6l-2 8h-6z" />
      </>
    ),
    escopeta: (
      <>
        <path d="M3 14h15l4-2h18v6H24l-4 6H9l4-6H3z" />
        <path d="M40 12h49v4H40zM43 18h24v5H43zM82 9h3v4h-3z" />
        <path d="M28 22h6l-2 8h-6z" />
      </>
    ),
    p40: (
      <>
        <path d="M8 13h10l3-3h30l8 3h18v4H59l-2 5h-9l-1-5H25l-3 5h-7l3-5H8z" />
        <path d="M77 14h14v3H77zM38 22h6v12h-6zM24 22h5l-2 7h-5z" />
      </>
    ),
    mp5: (
      <>
        <path d="M5 14h14l3-2h28l3 2h17v4H53l-2 4h-8l-1-4H24l-3 5h-7l3-5H5z" />
        <path d="M70 13h20v5H70zM34 22h7l2 9h-7zM20 22h5l-2 7h-5zM40 8h8v4h-8z" />
      </>
    ),
    p90: (
      <>
        <path d="M12 11h48l10 5v7H58l-4 5H34l-5-5H16l-4 6h-7l5-8v-6z" />
        <path d="M70 14h20v4H70zM20 8h38v3H20zM38 23h12l-3 7H40z" />
      </>
    ),
    thompson: (
      <>
        <path d="M3 15h16l4-3h25l3 3h22v4H51l-2 4H39l-2-4H22l-4 6H8l4-6H3z" />
        <path d="M73 14h18v3H73zM58 19h5v9h-5zM24 23h6l-2 8h-6z" />
        <circle cx="43" cy="26" r="7" />
        <circle cx="43" cy="26" r="2.6" fill="rgba(8,12,18,0.85)" />
      </>
    ),
  };
  return (
    <svg
      className="weapon-silhouette"
      viewBox="0 0 96 36"
      fill="currentColor"
      aria-hidden="true"
      focusable="false"
    >
      {shapes[id]}
    </svg>
  );
}

function BravoGame() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const gameRef = useRef<Game | null>(null);
  const [screen, setScreen] = useState<Screen>("menu");
  const [weapon, setWeapon] = useState<WeaponId>(() => settings.weapon);
  const [robotWeapon, setRobotWeapon] = useState<WeaponId>("fuzil");
  const [redWeapon, setRedWeapon] = useState<WeaponId>(() => settings.redWeapon);
  const [menuView, setMenuView] = useState<MenuView>("home");
  // modo escolhido na fileira do lobby: o botão JOGAR grande
  // abre a tela do modo (arma/dificuldade/sala, v200); o
  // botão Ajustes abre só as Configurações
  const [homeMode, setHomeMode] = useState<
    "bot" | "local" | "online" | "sala"
  >("online");
  // desenho do visual equipado (soldado, animal ou Ninja),
  // salvo no perfil; o do vermelho é o visual do segundo
  // jogador do X1 Local, escolhido na mesma lista unificada
  const [character, setCharacter] = useState<CharacterId>(() =>
    loadCharacter("character"),
  );
  const [redCharacter, setRedCharacter] = useState<CharacterId>(() =>
    loadCharacter("redCharacter"),
  );
  // Rei Dourado equipado (skin Dourada do Mestre), guardado
  // no perfil; os outros visuais moram no desenho acima. Um
  // visual só por vez: equipar um troca o outro.
  const [skin, setSkin] = useState<SkinId>(() => loadSkin());
  // filtro da tela Personagens: Todos | Liberados | Bloqueados
  const [visualFilter, setVisualFilter] = useState<
    "todos" | "liberados" | "bloqueados"
  >("todos");
  // emojis pra se comunicar com o adversário (só no online):
  // toca no botão 😊 na partida e os emojis aparecem pra escolher
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [fpsCap, setFpsCap] = useState<FpsCap>(() => settings.fps);
  // gráficos: Alto por padrão (luz, sombra e efeitos de tiro);
  // Baixo volta ao visual antigo e leve, nas Configurações
  const [graphics, setGraphics] = useState<GraphicsMode>(() => settings.graphics);
  // contador de FPS na partida: ativado por padrão, desliga nos Ajustes
  const [showFps, setShowFps] = useState<boolean>(() => settings.showFps);
  // música do menu e de ação na partida: ligada por padrão, desliga
  // nos Ajustes (os sons de tiro continuam sempre)
  const [musicOn, setMusicOn] = useState<boolean>(() => settings.musicOn);
  // layout personalizado dos botões (editor nos Ajustes),
  // salvo no perfil; null = posições/tamanhos padrão
  const [controlsLayout, setControlsLayout] = useState<ControlsLayout | null>(() =>
    loadControlsLayout(),
  );
  // transparência dos botões na partida (barrinha no editor),
  // salva no perfil; padrão 70% visível, dá pra aumentar até 100%
  const [controlsOpacity, setControlsOpacity] = useState<number>(() =>
    loadControlsOpacity(),
  );
  const [editingControls, setEditingControls] = useState(false);
  const [difficulty, setDifficulty] = useState<Difficulty>(
    () => settings.difficulty,
  );
  // nível do Bot escolhido no menu (pílulas Fácil/Normal/
  // Difícil) ou nos Ajustes: vale na hora e fica salvo na
  // perfil; a Ranqueada segue automática pela patente
  const pickDifficulty = useCallback((value: Difficulty) => {
    setDifficulty(value);
    updateSettings({ difficulty: value });
  }, []);
  const [arena, setArena] = useState<ArenaId>(() => settings.arena);
  // busca de partida online (matchmaking): procurando adversário agora
  const [searching, setSearching] = useState(false);
  const [searchSecs, setSearchSecs] = useState(0);
  const searchIdRef = useRef(0);
  const searchStartRef = useRef(0);
  const searchStartDateRef = useRef(0);
  // queda pro Bot quando o prazo da busca acaba (atualizado a cada
  // render pra nunca usar arma/arena velha de um fechamento antigo)
  const searchFallbackRef = useRef<() => void>(() => {});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [room, setRoom] = useState<RoomInfo | null>(null);
  const [, setSavedRoom] = useState<RoomInfo | null>(() => loadSavedRoom());
  const [phase, setPhase] = useState<Phase>("menu");
  const [scores, setScores] = useState({ me: 0, opp: 0 });
  const [winnerMe, setWinnerMe] = useState<boolean | null>(null);
  const [showEnd, setShowEnd] = useState(false);
  const [oppOnline, setOppOnline] = useState(true);
  // nome do jogador rival online (pessoa real), vindo do servidor
  const [oppName, setOppName] = useState<string | null>(null);
  // selo de verificado do rival, provado pelo servidor na sala
  const [oppVerified, setOppVerified] = useState(false);
  const [oppLeft, setOppLeft] = useState(false);
  const [connLost, setConnLost] = useState(false);
  // ping da partida (pedido do dono: "Coloca pra ver o ping"):
  // ida e volta até o servidor medida numa ação leve (sem banco),
  // só na partida online e na busca — contra o Bot a partida é
  // 100% local e o ping é 0ms fixo, sem medir rede nenhuma.
  // Medir no sync misturava o trabalho do servidor no número e
  // o ping parecia maior que o da conexão. A primeira chamada
  // de cada partida é só aquecimento (conexão fria) e não entra
  // no perfil; o valor mostrado é a mediana das amostras
  // recentes, pra um pico isolado não envenenar o indicador.
  const [pingMs, setPingMs] = useState<number | null>(null);
  const pingSamplesRef = useRef<{ at: number; rtt: number }[]>([]);
  const notePing = useCallback((rttMs: number) => {
    if (!Number.isFinite(rttMs) || rttMs < 0) return;
    const now = performance.now();
    const samples = pingSamplesRef.current.filter((x) => now - x.at < 8000);
    samples.push({ at: now, rtt: Math.min(rttMs, 3000) });
    pingSamplesRef.current = samples.slice(-7);
    const sorted = pingSamplesRef.current.map((x) => x.rtt).sort((a, b) => a - b);
    const median = sorted[Math.floor(sorted.length / 2)] ?? rttMs;
    setPingMs(Math.round(median));
  }, []);
  const resetPing = useCallback(() => {
    // amostras da busca/partida anterior ainda valem se são
    // recentes: o chip já abre com o ping de verdade em vez de
    // "medindo" ou de um número frio
    const last = pingSamplesRef.current[pingSamplesRef.current.length - 1];
    if (!last || performance.now() - last.at > 8000) {
      pingSamplesRef.current = [];
      setPingMs(null);
    }
  }, []);
  // manda um sync na hora (tiro/escudo/granada/emoji não esperam
  // o próximo tique do relógio de sincronização)
  const syncNowRef = useRef<(() => void) | null>(null);
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);
  // a partida contra o bot conta rank? Só quando ela veio da busca
  // online (não achou jogador e caiu contra o Bot). Treino pelo
  // menu Robô não conta pontos nem patente. O estado espelha o ref
  // pra tela saber na hora se sair dessa partida perde ponto
  const botRankedRef = useRef(false);
  const [botRanked, setBotRanked] = useState(false);
  // aviso no menu depois de abandonar a ranqueada: quantos pontos
  // perdeu e com quantos ficou (some tocando nele)
  const [forfeitMsg, setForfeitMsg] = useState("");
  // abandonou a ranqueada fechando o jogo: a perda de derrota fica
  // devendo até o perfil carregar do servidor (senão o total antigo
  // do perfil desfaria a perda) ou até voltar pro menu
  const forfeitOwedRef = useRef(false);
  // já abandonou a partida atual pelo botão Sair: o sync que ainda
  // chega enquanto sai não pode contar ponto de novo nela
  const forfeitedRef = useRef(false);
  // partida ranqueada registrada no servidor em andamento agora:
  // é ela que o aviso de fechamento (X, voltar, recarregar,
  // fechar a aba) abandona no servidor na hora
  const rankedMatchRef = useRef<RankedPending | null>(null);
  // a ranqueada tá valendo agora (jogando de verdade: não é
  // busca, entrada nem contagem, não acabou, rival não saiu):
  // fechar nesse estado é abandono e perde a derrota
  const rankedActiveRef = useRef(false);
  // quando a ranqueada atual foi registrada (contra o Bot, sair
  // ainda na contagem não conta derrota: a partida nem começou)
  const rankedStartedAtRef = useRef(0);
  // fechamento da ranqueada anterior ainda a caminho do
  // servidor: registrar a próxima espera ele chegar, pra
  // vitória já decidida não virar abandono da partida antiga
  const rankedSettleInFlightRef = useRef<Promise<unknown> | null>(null);
  // abriu com ranqueada pendente da chave do perfil anterior: enquanto o
  // abandono não desconta no servidor, nenhum sync de menu manda
  // o total antigo pra lá (ele ressuscitaria os pontos)
  const rankedGateRef = useRef(loadRankedPending() !== null);
  // desfecho de ranqueada que ainda não chegou no servidor (rede
  // falhou no fim da partida): tenta de novo no menu, pra
  // varredura de abandono não descontar partida já terminada
  const rankedRetryRef = useRef<{
    action: "resolve" | "forfeit";
    pending: RankedPending;
    outcome?: "won" | "lost" | "cancelled";
  } | null>(null);
  // sair da partida atual (botão Sair da tela): o gesto de voltar
  // no meio da ranqueada usa o mesmo caminho, com o mesmo desconto
  const exitMatchRef = useRef<() => void>(() => {});
  const screenRef = useRef(screen);
  screenRef.current = screen;
  // fase da sala espelhada em ref pro relógio do sync decidir o
  // ritmo sem reiniciar o efeito a cada mudança de fase
  const phaseRef = useRef(phase);
  phaseRef.current = phase;
  // placar espelhado em ref pro aviso de fechamento: placar já
  // decidido (4 rodadas) nunca vira abandono ao fechar o jogo
  const scoresRef = useRef(scores);
  scoresRef.current = scores;
  const [botEnd, setBotEnd] = useState<{
    won: boolean;
    me: number;
    opp: number;
    ranked: boolean;
    // nome do adversário IA daquela partida, pra tela final
    name: string;
    // partida do modo Duo: tela final fala do duo, não de um bot só
    duo?: boolean;
  } | null>(null);
  const [localEnd, setLocalEnd] = useState<{ winner: number; me: number; opp: number } | null>(null);
  // tela final com a arena no fundo (pedido do dono,
  // 2026-12-27): quando ela entra em qualquer modo, o canvas
  // para de desenhar o anúncio e a barrinha e vira só o fundo
  // — arena da última rodada e lutadores atrás da faixa
  // VITÓRIA!/DERROTA! e do placar. Na revanche ela sai e o
  // canvas volta ao normal
  useEffect(() => {
    gameRef.current?.setEndOverlayShown(
      showEnd || botEnd !== null || localEnd !== null,
    );
  }, [showEnd, botEnd, localEnd]);
  // pontos do jogador e quanto a última partida
  // rendeu (+pontos, -pontos ou 0 no piso de 1.000), pra tela final
  const tokenRef = useRef(loadToken());
  const [points, setPoints] = useState<number>(() => loadPoints());
  // XP do nível do perfil (servidor manda; aqui é só o cache pra
  // mostrar nome + patente + nível lá em cima já na abertura)
  const [profileXp, setProfileXp] = useState<number>(() => loadXp());
  // XP só sobe na mesma conta: sync com cópia velha do
  // servidor não derruba o nível na tela. `force` é a troca
  // de conta (adotar o perfil que entrou, mesmo com XP menor
  // que o da conta anterior neste celular — sem vazar nível).
  const applyProfileXp = useCallback(
    (xp: number | null | undefined, force = false) => {
      if (xp === null || xp === undefined || !Number.isFinite(xp)) return;
      const incoming = Math.max(0, Math.floor(xp));
      const next = force
        ? incoming
        : Math.max(incoming, savedGame.xp ?? 0);
      setProfileXp(next);
      try {
        savedGame.xp = next;
      } catch {
        /* sem salvar, vale só nesta abertura */
      }
    },
    [],
  );
  // histórico do online + país do perfil (servidor manda; cache
  // local só pra mostrar de cara ao abrir o perfil)
  const [onlineWins, setOnlineWins] = useState<number>(() =>
    loadRecordCount("wins"),
  );
  const [onlineLosses, setOnlineLosses] = useState<number>(() =>
    loadRecordCount("losses"),
  );
  const [country, setCountry] = useState<string>(() => loadCountry());
  const countryRef = useRef(country);
  countryRef.current = country;
  // vitórias/derrotas também só sobem na mesma conta (cópia
  // velha do servidor não apaga histórico na tela); `force`
  // é a troca de conta ao adotar o perfil que entrou
  const applyOnlineRecord = useCallback(
    (
      wins: number | null | undefined,
      losses: number | null | undefined,
      nextCountry?: string | null,
      force = false,
    ) => {
      if (wins !== null && wins !== undefined && Number.isFinite(wins)) {
        const incoming = Math.max(0, Math.floor(wins));
        const next = force ? incoming : Math.max(incoming, savedGame.wins ?? 0);
        setOnlineWins(next);
        try {
          savedGame.wins = next;
        } catch {
          /* sem salvar, vale só nesta abertura */
        }
      }
      if (losses !== null && losses !== undefined && Number.isFinite(losses)) {
        const incoming = Math.max(0, Math.floor(losses));
        const next = force
          ? incoming
          : Math.max(incoming, savedGame.losses ?? 0);
        setOnlineLosses(next);
        try {
          savedGame.losses = next;
        } catch {
          /* sem salvar, vale só nesta abertura */
        }
      }
      if (nextCountry && COUNTRIES.some(([c]) => c === nextCountry)) {
        setCountry(nextCountry);
        countryRef.current = nextCountry;
        try {
          savedGame.country = nextCountry;
        } catch {
          /* sem salvar, vale só nesta abertura */
        }
      }
    },
    [],
  );
  const pointsRef = useRef<number | null>(null);
  if (pointsRef.current === null) pointsRef.current = points;
  // resultado da última partida ranqueada, fotografado na hora em
  // que os pontos são dados: a tela final anima a partir daqui e
  // nenhuma atualização posterior de pontos quebra a contagem
  const [pointsResult, setPointsResult] = useState<{
    delta: number;
    total: number;
    seq: number;
    xpGain?: number;
    xpTotal?: number;
  } | null>(null);
  const pointsSeqRef = useRef(0);
  // ranking global: nome escolhido pelo jogador (vazio = ainda não
  // entrou), tabela dos melhores vinda do servidor e estado da tela
  const [playerName, setPlayerName] = useState<string>(() => loadPlayerName());
  const playerNameRef = useRef(playerName);
  playerNameRef.current = playerName;
  const [nameDraft, setNameDraft] = useState<string>(() => loadPlayerName());
  const [leaderboard, setLeaderboard] = useState<Leaderboard | null>(null);
  // perfil de outro jogador aberto tocando nele no Top
  // Regional ou em Amigos/busca (null = o perfil aberto é o
  // teu): banner, país, patente, nível, ID dele com copiar
  // (v220), partidas, vitórias e derrotas. position só vem
  // do Top Regional; returnTo diz pra onde o Voltar leva.
  const [viewedProfile, setViewedProfile] = useState<{
    name: string;
    points: number;
    verified: boolean;
    wins: number;
    losses: number;
    country: string;
    // só o Nv. público: XP de outro jogador não vem do
    // servidor nem aparece no perfil dele (v221)
    level: number;
    playerId: number | null;
    position: number | null;
    returnTo: "ranking" | "friends";
  } | null>(null);
  const [rankBusy, setRankBusy] = useState(false);
  const [rankError, setRankError] = useState("");
  // ID numérico do jogador (permanente, servidor manda ao
  // entrar e na tela Amigos) + lista de amigos/pedidos
  const [myPlayerId, setMyPlayerId] = useState<number | null>(null);
  const [friendsData, setFriendsData] = useState<FriendsData | null>(null);
  const [friendsBusy, setFriendsBusy] = useState(false);
  const [friendsError, setFriendsError] = useState("");
  const [friendsMsg, setFriendsMsg] = useState("");
  const [friendIdDraft, setFriendIdDraft] = useState("");
  const [friendSearch, setFriendSearch] = useState<FriendSearch | null>(null);
  const [friendActionBusy, setFriendActionBusy] = useState(false);
  const [copiedPlayerId, setCopiedPlayerId] = useState<number | null>(null);
  // conta do jogador com nome de usuário e senha (sem
  // e-mail), como na v177: Entrar/Criar Conta antes do menu.
  // Ao abrir o jogo, o perfil salvo neste aparelho que já
  // tem senha volta direto pro menu; perfil antigo ainda
  // sem senha define a senha no Entrar com o mesmo nome
  // (a sessão salva aqui prova a posse), sem
  // resetar nada. Vários perfis podem morar no mesmo
  // celular, cada um com pontos, patente, visual e HUD
  // próprios — trocar de conta pede a senha e não apaga nada.
  const [savedProfileKey, setSavedProfileKey] = useState<string>(
    () => savedGame.savedProfileKey ?? "",
  );
  const savedProfileKeyRef = useRef(savedProfileKey);
  savedProfileKeyRef.current = savedProfileKey;
  // portão da conta: "checking" = conferindo o perfil salvo
  // neste aparelho no servidor, "profiles" = tela de
  // Entrar/Criar Conta, "in" = menu
  const [profileState, setProfileState] = useState<
    "checking" | "profiles" | "in"
  >(() => (savedGame.savedProfileKey ? "checking" : "profiles"));
  // perfis salvos neste celular (lista da tela de perfis)
  const [savedProfiles, setSavedProfiles] = useState<SavedProfile[]>(() =>
    loadSavedProfiles(),
  );
  // remoção de perfil deste celular pede dois toques
  const [removeProfileToken, setRemoveProfileToken] = useState("");
  // intenção guardada de quando a chave do perfil cai no meio do caminho
  // pra Ranqueada BR: ao entrar de novo, vai direto pra ela
  // ("view") ou já começa a busca ("play")
  const rankedIntentRef = useRef<"view" | "play" | null>(null);
  const rankedPlayRef = useRef<(() => void) | null>(null);
  // o perfil salvo não conferiu nesta abertura: volta pra tela
  // de perfis sem apagar o perfil salvo neste aparelho
  const [profileRefreshFailed, setProfileRefreshFailed] = useState(false);
  // selo de verificado de influenciador do meu perfil: só o
  // servidor diz (entrar no perfil, sala, busca)
  const [myVerified, setMyVerified] = useState<boolean>(
    () => !!savedGame.savedProfileKey && savedGame.verified,
  );
  const myVerifiedRef = useRef(myVerified);
  myVerifiedRef.current = myVerified;
  const applyMyVerified = useCallback((verified: boolean) => {
    setMyVerified(verified);
    myVerifiedRef.current = verified;
    savedGame.verified = verified;
  }, []);
  // com chave do perfil nesta abertura, só salva pontos depois de
  // buscar o total do servidor (senão um total velho apagaria
  // o que foi jogado na abertura anterior)
  const profileReadyRef = useRef(savedProfileKey === "");
  const [profileBusy, setProfileBusy] = useState(false);
  const [profileError, setProfileError] = useState("");
  const [profileMsg, setProfileMsg] = useState("");
  // tela de Entrar/Criar Conta: aba aberta, senha digitada
  // (nunca fica salva no aparelho — some ao entrar, trocar
  // de aba ou errar) e mostrar/ocultar a senha
  const [authMode, setAuthMode] = useState<"login" | "register">("login");
  const [passwordDraft, setPasswordDraft] = useState("");
  const [confirmPasswordDraft, setConfirmPasswordDraft] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  // já entrou nesta abertura (sessão salva conferida ou
  // nome+senha certos): é o que libera o menu e o botão
  // "Voltar pro menu" na tela de trocar de conta. Só ter a
  // sessão salva de um perfil ainda sem senha NÃO libera.
  const [loggedIn, setLoggedIn] = useState(false);
  // v217: se o campo ficou com o nome que a trava anti-imitação
  // sugeriu por engano pro dono (perfil salvo neste celular +
  // números, ex.: danielserra1234 com danielserra salvo aqui),
  // volta pro nome salvo exato e pra aba Entrar — o dono entra
  // na conta dele, nunca numa conta parecida. Nome que também
  // tá salvo aqui (conta de verdade de outra pessoa neste
  // celular) não é mexido.
  useEffect(() => {
    const draft = nameDraft.trim().toLowerCase();
    if (!draft) return;
    if (
      savedProfiles.some(
        (profile) => profile.name.trim().toLowerCase() === draft,
      )
    ) {
      return;
    }
    const saved = savedProfiles.find((profile) => {
      const savedName = profile.name.trim().toLowerCase();
      return (
        savedName.length >= 2 &&
        draft.startsWith(savedName) &&
        /^\d+$/.test(draft.slice(savedName.length))
      );
    });
    if (saved) {
      setNameDraft(saved.name);
      setAuthMode("login");
    }
    // só na abertura: depois o campo é do jogador
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // boas-vindas/perfil criada no menu principal vira toast
  // discreto flutuando sobre a arte (não empurra nada do
  // layout) e some sozinho em 3 segundos; tocar nele fecha
  // antes. Fora do menu (perfis) o aviso fica como está.
  useEffect(() => {
    if (!profileMsg || screen !== "menu" || profileState !== "in" || menuView !== "home") {
      return;
    }
    const t = window.setTimeout(() => setProfileMsg(""), 3000);
    return () => window.clearTimeout(t);
  }, [profileMsg, screen, profileState, menuView]);
  // prova do perfil aberto pra mandar pro servidor: a chave do perfil
  // desta abertura
  const profileProof = useCallback((): {
    profileKey?: string;
  } => {
    if (savedProfileKeyRef.current) {
      return { profileKey: savedProfileKeyRef.current };
    }
    return {};
  }, []);
  // perfil aberto nesta abertura (entrou de verdade)?
  const hasProfile =
    loggedIn && savedProfileKey !== "" && !profileRefreshFailed;
  // trava da Ranqueada BR: sem entrar na conta, volta pra
  // tela de Entrar/Criar Conta em vez de deixar jogar. Devolve
  // true só se o perfil já tá aberto e pode jogar. `force` é
  // quando o servidor recusou a chave do perfil salva.
  const requireProfileForRanked = (
    intent: "view" | "play",
    force = false,
  ): boolean => {
    if (!force && hasProfile) return true;
    rankedIntentRef.current = intent;
    setProfileError("");
    setProfileMsg("");
    setPasswordDraft("");
    setConfirmPasswordDraft("");
    setSavedProfiles(loadSavedProfiles());
    setProfileState("profiles");
    return false;
  };
  // total esperando o perfil carregar pra salvar: vitória/derrota/
  // abandono enquanto o refresh do perfil ainda tá a caminho não
  // pode ser descartado — senão o servidor fica com o total
  // antigo e, ao reabrir, ele desfaz a perda (sair da ranqueada
  // parecia não perder ponto). Fila o total mais novo e salva
  // assim que o perfil carregar.
  const pendingProfileSaveRef = useRef<number | null>(null);
  // salva os pontos no perfil (sem travar o jogo se a rede falhar;
  // o próximo salvamento acerta)
  const saveProfilePoints = useCallback(
    (total: number) => {
      const proof = profileProof();
      if (!proof.profileKey) return;
      // abandono da chave do perfil anterior ainda descontando no
      // servidor: salvar o total antigo agora ressuscitaria os
      // pontos descontados. Espera o desconto fechar.
      if (!profileReadyRef.current || rankedGateRef.current) {
        pendingProfileSaveRef.current = total;
        return;
      }
      pendingProfileSaveRef.current = null;
      void api
        .saveProfile({
          profileKey: proof.profileKey,
          points: total,
        })
        .catch(() => {});
    },
    [profileProof],
  );
  const flushPendingProfileSave = useCallback(() => {
    const pending = pendingProfileSaveRef.current;
    if (pending === null || !profileReadyRef.current || rankedGateRef.current) return;
    pendingProfileSaveRef.current = null;
    // salva o total vigente, nunca um total velho enfileirado
    // antes de um desconto de abandono
    saveProfilePoints(pointsRef.current ?? pending);
  }, [saveProfilePoints]);
  // manda nome + pontos pro servidor e guarda a tabela que volta;
  // sem internet só falha em silêncio (o próximo sync acerta)
  const syncProfile = useCallback(async (name: string, total: number) => {
    // abandono da chave do perfil anterior ainda descontando: mandar o
    // total antigo pro ranking ressuscitaria os pontos
    if (rankedGateRef.current) return null;
    try {
      // com perfil ativa, manda a prova junto: é ela que mostra
      // que os registros repetidos desse nome são do mesmo jogador
      const proof = profileProof();
      const res = await api.syncProfile({
        token: tokenRef.current,
        name,
        points: total,
        ...(proof.profileKey ? { profileKey: proof.profileKey } : {}),
        country: countryRef.current,
      });
      setLeaderboard(res);
      // XP/histórico só valem se o "eu" da tabela é esta conta:
      // registro do aparelho com nome da conta anterior neste
      // celular nunca empresta nível pra conta aberta
      const meEntry = res.players.find((pl) => pl.me);
      if (
        !meEntry ||
        meEntry.name.trim().toLowerCase() === name.trim().toLowerCase()
      ) {
        applyProfileXp(res.myXp);
        applyOnlineRecord(res.myWins, res.myLosses, res.myCountry);
      }
      if (res.nameReserved) {
        // nome já é de um perfil (ou tá cortado): o servidor não
        // criou jogador novo com ele; o dono entra com o nome
        // dele pra continuar na mesma patente
        setRankError(
          "Esse nome já é de um perfil salvo em outro celular! Entra com tua conta ou escolhe um nome bem diferente pra jogar aqui.",
        );
      } else if (proof.profileKey) {
        setRankError("");
      }
      // o nome do perfil é o nome oficial: se o servidor devolveu o
      // nome completo do perfil e este aparelho estava com outro
      // (ex.: editado no campo antigo do ranking), adota o do perfil
      // pra mostrar o mesmo nome completo em todo lugar
      const me = meEntry;
      if (me && me.name.length >= 2 && me.name !== playerNameRef.current) {
        setPlayerName(me.name);
        setNameDraft(me.name);
        
        try {
          savedGame.playerName = me.name;
        } catch {
          /* sem salvar, vale só nesta abertura */
        }
      }
      return res;
    } catch {
      return null;
    }
  }, [profileProof, applyProfileXp, applyOnlineRecord]);
  // trava pra partido contar pontos uma vez só (o sync online repete
  // o fim de partida várias vezes; partida nova libera de novo)
  const pointsAwardedRef = useRef(false);
  // adota o total que o servidor devolveu depois de aplicar o
  // ganho/perda da ranqueada: é a pontuação nova, já descontada
  const adoptServerPoints = useCallback(
    (total: number, delta?: number, xp?: number, xpGain?: number) => {
      const next = normalizePoints(total);
      pointsRef.current = next;
      setPoints(next);
      pointsSeqRef.current += 1;
      if (delta !== undefined) {
        setPointsResult({
          delta,
          total: next,
          seq: pointsSeqRef.current,
          xpGain,
          xpTotal: xp,
        });
      }
      pendingProfileSaveRef.current = null;
      applyProfileXp(xp);
      try {
        savedGame.points = next;
      } catch {
        /* sem salvar, vale só nesta abertura */
      }
    },
    [applyProfileXp],
  );
  const rankedArgs = useCallback(
    (pending: RankedPending) => ({
      matchId: pending.matchId ?? "",
      token: tokenRef.current,
      name: playerNameRef.current,
      kind: pending.kind,
      ...(pending.code ? { code: pending.code } : {}),
      ...(pending.slot !== undefined ? { slot: pending.slot } : {}),
      ...profileProof(),
    }),
    [profileProof],
  );
  // fecha a ranqueada no servidor (vitória, derrota, abandono ou
  // rival que saiu): ele aplica o ganho/perda da patente uma vez
  // só e devolve a pontuação nova. Rede falhou: fica pra tentar
  // de novo no menu, pra partida terminada não virar abandono.
  const settleRankedOnServer = useCallback(
    (
      action: "resolve" | "forfeit",
      pending: RankedPending,
      outcome?: "won" | "lost" | "cancelled",
    ) => {
      const run = (async () => {
      if (!pending.matchId) return null;
      const seqAtStart = pointsSeqRef.current;
      try {
        const res =
          action === "forfeit"
            ? await api.forfeitRankedMatch(rankedArgs(pending))
            : await api.resolveRankedMatch({
                ...rankedArgs(pending),
                outcome: outcome ?? "cancelled",
              });
        if (res.status === "active") {
          // servidor ainda não fechou (trava anti-hacker de
          // vitória): tenta de novo no menu até o ganho entrar
          rankedRetryRef.current = { action, pending, outcome };
          return res;
        }
        if (rankedRetryRef.current?.pending.matchId === pending.matchId) {
          rankedRetryRef.current = null;
        }
        // servidor fechou a partida: só agora a pendência salva
        // some (se ela ainda é desta partida — uma ranqueada nova
        // pode ter começado enquanto o aviso ia e voltava)
        if (res.ok && loadRankedPending()?.matchId === pending.matchId) {
          saveRankedPending(null);
        }
        // adota o total do servidor, menos se outra partida já
        // mexeu nos pontos enquanto o aviso ia e voltava
        if (res.ok) applyOnlineRecord(res.wins, res.losses);
        if (
          res.ok &&
          (res.status === "won" || res.status === "lost" || res.status === "forfeited") &&
          pointsSeqRef.current === seqAtStart
        ) {
          adoptServerPoints(res.points, res.delta, res.xp, res.xpGain);
        }
        return res;
      } catch {
        rankedRetryRef.current = { action, pending, outcome };
        return null;
      }
      })();
      rankedSettleInFlightRef.current = run;
      void run.finally(() => {
        if (rankedSettleInFlightRef.current === run) {
          rankedSettleInFlightRef.current = null;
        }
      });
      return run;
    },
    [rankedArgs, adoptServerPoints, applyOnlineRecord],
  );
  // registra a ranqueada no servidor na hora em que ela começa:
  // é esse registro que faz fechar o jogo no meio descontar a
  // derrota mesmo sem voltar pro menu. Se o fechamento da
  // partida anterior ainda tá a caminho, o registro novo espera
  // ele chegar: começar outra não transforma vitória já
  // decidida em abandono da antiga.
  const registerRankedMatch = useCallback(
    (pending: RankedPending) => {
      rankedMatchRef.current = pending;
      // só vira "jogando de verdade" quando a luta começa
      // (efeito da fase/placar); busca/entrada/contagem não conta
      rankedActiveRef.current = false;
      rankedStartedAtRef.current = Date.now();
      saveRankedPending({ ...pending, startedAt: rankedStartedAtRef.current });
      if (!pending.matchId) return;
      const start = () =>
        api.startRankedMatch(rankedArgs(pending)).catch(() => {
          // sem rede agora: a partida começa do mesmo jeito (contra
          // o Bot ela é 100% local e nunca espera o servidor); o
          // desfecho/abandono cria o registro na hora se precisar
        });
      const inFlight = rankedSettleInFlightRef.current;
      if (inFlight) {
        void inFlight.then(start, start);
      } else {
        void start();
      }
    },
    [rankedArgs],
  );
  // rival saiu primeiro (ou a partida nem começou): fecha o
  // registro sem desconto nenhum pra quem ficou
  const cancelRankedMatch = useCallback(() => {
    const pending = rankedMatchRef.current;
    rankedMatchRef.current = null;
    rankedActiveRef.current = false;
    if (pending?.matchId) {
      // pendência fica salva com o desfecho até o servidor
      // confirmar: fechar o jogo antes disso não vira abandono
      saveRankedPending({ ...pending, outcome: "cancelled" });
      void settleRankedOnServer("resolve", pending, "cancelled");
    } else {
      saveRankedPending(null);
    }
  }, [settleRankedOnServer]);
  // aplica ganho/perda de UMA partida ranqueada neste aparelho
  // (animação da tela final). Com registro no servidor, quem
  // soma/desconta de verdade é ele; sem registro (partida antiga)
  // salva no ranking e no perfil do jeito de antes. Partida
  // resolvida apaga a pendência: ninguém perde duas vezes.
  const applyMatchPoints = useCallback(
    (
      won: boolean,
      opts?: { skipServerSync?: boolean },
    ): { delta: number; total: number } => {
      const prev = normalizePoints(pointsRef.current ?? START_POINTS);
      // ganho/perda conforme a patente atual: baixa ganha muito e
      // perde pouco; alta aperta. Piso de 1.000 (Bronze I)
      const current = rankOf(prev);
      const next = Math.max(
        START_POINTS,
        prev + (won ? current.win : -current.loss),
      );
      pointsRef.current = next;
      setPoints(next);
      pointsSeqRef.current += 1;
      setPointsResult({ delta: next - prev, total: next, seq: pointsSeqRef.current });
      saveRankedPending(null);
      rankedMatchRef.current = null;
      rankedActiveRef.current = false;
      try {
        savedGame.points = next;
      } catch {
        /* sem salvar, vale só nesta abertura */
      }
      if (!opts?.skipServerSync) {
        // já atualiza o ranking global e o perfil com o total novo
        const name = playerNameRef.current;
        if (name) void syncProfile(name, next);
        saveProfilePoints(next);
      }
      return { delta: next - prev, total: next };
    },
    [syncProfile, saveProfilePoints],
  );
  const awardPoints = useCallback(
    (won: boolean) => {
      if (pointsAwardedRef.current) return;
      pointsAwardedRef.current = true;
      const pending = rankedMatchRef.current;
      applyMatchPoints(won, { skipServerSync: !!pending?.matchId });
      if (pending?.matchId) {
        // pendência salva com o desfecho até o servidor
        // confirmar: fechar o jogo na tela final não desfaz
        // o ganho/perda nem vira abandono ao reabrir
        saveRankedPending({ ...pending, outcome: won ? "won" : "lost" });
        void settleRankedOnServer("resolve", pending, won ? "won" : "lost");
      }
    },
    [applyMatchPoints, settleRankedOnServer],
  );
  // recado da perda por abandono, mostrado no menu ao voltar:
  // quantos pontos perdeu e a pontuação nova, já descontada
  const showForfeitMsg = useCallback(
    (res: { delta: number; total: number }, rankLabel: string, closedGame: boolean) => {
      setForfeitMsg(
        res.delta < 0
          ? `🏳️ ${closedGame ? "Você abandonou a ranqueada" : "Você saiu da ranqueada"} e perdeu ${fmtPoints(-res.delta)} pontos — igual a uma derrota no ${rankLabel}. Agora você tem ${fmtPoints(res.total)} pontos.`
          : `🏳️ ${closedGame ? "Você abandonou a ranqueada" : "Você saiu da ranqueada"}: derrota no ${rankLabel}, mas teus pontos já estavam no piso de ${fmtPoints(START_POINTS)} — ficou com ${fmtPoints(res.total)} pontos.`,
      );
    },
    [],
  );
  // sair da partida ranqueada em andamento pelo botão Sair (ou
  // pelo voltar): perde os pontos de derrota da patente, uma vez
  // só, descontado no servidor na hora
  const forfeitCurrentRanked = useCallback(() => {
    if (pointsAwardedRef.current) return;
    pointsAwardedRef.current = true;
    forfeitedRef.current = true;
    const pending = rankedMatchRef.current;
    const rankLabel = rankOf(pointsRef.current ?? START_POINTS).label;
    const res = applyMatchPoints(false, {
      skipServerSync: !!pending?.matchId,
    });
    showForfeitMsg(res, rankLabel, false);
    if (pending?.matchId) {
      // pendência salva com o abandono até o servidor confirmar:
      // fechar o jogo logo depois de sair não desfaz o desconto
      saveRankedPending({ ...pending, outcome: "forfeited" });
      void settleRankedOnServer("forfeit", pending).then((serverRes) => {
        if (serverRes?.ok && serverRes.status === "forfeited") {
          showForfeitMsg(
            { delta: serverRes.delta, total: serverRes.points },
            rankOf(serverRes.points - serverRes.delta).label,
            false,
          );
        }
      });
    }
  }, [applyMatchPoints, showForfeitMsg, settleRankedOnServer]);
  // perda devendo de abandono fechando o jogo (detectado ao abrir
  // ou ao começar outra partida): desconta no servidor e mostra
  // o aviso com a pontuação nova já descontada ao voltar
  const owedPendingRef = useRef<RankedPending | null>(null);
  const applyOwedForfeit = useCallback(() => {
    if (!forfeitOwedRef.current) return;
    const pending = owedPendingRef.current;
    if (pending?.matchId) {
      forfeitOwedRef.current = false;
      // desfecho salvo na pendência (saiu pelo Sair, terminou a
      // partida ou o rival saiu primeiro, mas fechou o jogo
      // antes de o servidor confirmar) fecha como ele é; sem
      // desfecho salvo, fechou no meio = abandono
      const settle =
        pending.outcome && pending.outcome !== "forfeited"
          ? settleRankedOnServer("resolve", pending, pending.outcome)
          : settleRankedOnServer("forfeit", pending);
      void settle.then((res) => {
        if (!res?.ok) {
          // sem rede: continua devendo e tenta de novo no menu;
          // o total antigo não vai pro servidor enquanto isso
          forfeitOwedRef.current = true;
          if (!pending.outcome || pending.outcome === "forfeited") {
            setForfeitMsg(
              "🏳️ Você abandonou a ranqueada. Os pontos de derrota vão ser descontados assim que a conexão voltar.",
            );
          }
          return;
        }
        owedPendingRef.current = null;
        rankedGateRef.current = false;
        // só apaga a pendência salva se ela ainda é desta partida
        // (uma ranqueada nova pode ter começado enquanto descontava)
        if (loadRankedPending()?.matchId === pending.matchId) {
          saveRankedPending(null);
        }
        if (res.status === "forfeited") {
          showForfeitMsg(
            { delta: res.delta, total: res.points },
            rankOf(res.points - res.delta).label,
            true,
          );
        } else {
          setForfeitMsg("");
        }
        const name = playerNameRef.current;
        if (name) void syncProfile(name, pointsRef.current ?? res.points);
        saveProfilePoints(pointsRef.current ?? res.points);
      });
      return;
    }
    // pendência antiga, sem registro no servidor: desconta aqui
    // depois que o perfil carregar (o total dela desfaria a perda)
    if (!profileReadyRef.current) return;
    forfeitOwedRef.current = false;
    owedPendingRef.current = null;
    rankedGateRef.current = false;
    const rankLabel = rankOf(pointsRef.current ?? START_POINTS).label;
    const res = applyMatchPoints(false);
    showForfeitMsg(res, rankLabel, true);
  }, [applyMatchPoints, showForfeitMsg, settleRankedOnServer, syncProfile, saveProfilePoints]);
  // começar outra partida (treino, local, busca nova, sala por
  // código) com ranqueada pendente de outra chave do perfil = abandonou
  // ela: perde a derrota no servidor, sem voltar pra sala dela
  const abandonPendingRanked = useCallback((exceptCode?: string) => {
    if (screenRef.current !== "menu") return;
    let pending = loadRankedPending();
    if (!pending) return;
    // reconectar na mesma sala ranqueada não abandona nada:
    // é a mesma partida continuando
    if (exceptCode && pending.kind === "online" && pending.code === exceptCode) {
      return;
    }
    // pendência contra o Bot ainda na contagem: a partida nem
    // começou, cancela sem contar derrota
    if (
      pending.kind === "bot" &&
      !pending.outcome &&
      pending.startedAt &&
      Date.now() - pending.startedAt < 3400
    ) {
      pending = { ...pending, outcome: "cancelled" };
      saveRankedPending(pending);
    }
    if (owedPendingRef.current?.matchId === pending.matchId && forfeitOwedRef.current) {
      applyOwedForfeit();
      return;
    }
    owedPendingRef.current = pending;
    forfeitOwedRef.current = true;
    rankedGateRef.current = true;
    applyOwedForfeit();
  }, [applyOwedForfeit]);
  // abriu o jogo com ranqueada pendente da chave do perfil anterior:
  // fechou no meio (X do app, voltar, recarregar, fechar a aba),
  // então é abandono — desconta a derrota no servidor e mostra o
  // aviso com a pontuação nova já descontada. Não dá pra voltar
  // pra sala dela e continuar como se nada tivesse acontecido.
  const pendingCheckedRef = useRef(false);
  useEffect(() => {
    if (pendingCheckedRef.current) return;
    pendingCheckedRef.current = true;
    let pending = loadRankedPending();
    if (!pending) {
      rankedGateRef.current = false;
      return;
    }
    // fechou ainda na contagem contra o Bot e reabriu já: a
    // partida nem começou, cancela sem contar derrota
    if (
      pending.kind === "bot" &&
      !pending.outcome &&
      pending.startedAt &&
      Date.now() - pending.startedAt < 3400
    ) {
      pending = { ...pending, outcome: "cancelled" };
      saveRankedPending(pending);
    }
    rankedGateRef.current = true;
    owedPendingRef.current = pending;
    forfeitOwedRef.current = true;
    // a sala da partida abandonada não volta: sair dela já era
    const saved = loadSavedRoom();
    if (pending.kind === "online" && saved?.code === pending.code) {
      setSavedRoom(null);
      try {
        savedGame.room = null;
      } catch {
        /* ok */
      }
    }
    if (!pending.outcome || pending.outcome === "forfeited") {
      setForfeitMsg("🏳️ Você abandonou a ranqueada — descontando os pontos de derrota…");
    }
    applyOwedForfeit();
  }, [applyOwedForfeit]);
  // a ranqueada tá valendo agora? Só jogando de verdade:
  // busca, entrada e contagem não contam; partida decidida,
  // rival que saiu primeiro ou tela final não é abandono
  useEffect(() => {
    const onlineLive =
      screen === "online" &&
      !!room?.matched &&
      (phase === "play" || phase === "roundEnd") &&
      !oppLeft &&
      scores.me < WIN_SCORE &&
      scores.opp < WIN_SCORE;
    const botLive = screen === "bot" && botRanked && !botEnd;
    rankedActiveRef.current =
      (onlineLive || botLive) && rankedMatchRef.current !== null;
  }, [screen, room, phase, scores, oppLeft, botRanked, botEnd]);
  // fechar de qualquer jeito no meio da ranqueada perde ponto:
  // X do app, voltar, recarregar e fechar a aba disparam o
  // pagehide, que manda o abandono pro servidor na hora; se o
  // aviso não sair, a varredura do servidor desconta quem
  // sumiu, mesmo sem voltar pro menu. Ir pra segundo plano
  // marca a hora no servidor: voltar rápido continua a
  // partida, ficar fora vira abandono. Enquanto joga contra
  // jogador real, um sinal de vida a cada 10s mostra que
  // continua na partida. Contra o Bot NÃO vai sinal nenhum
  // durante a partida: ela roda 100% neste aparelho, sem rede
  // (ping 0ms) — o registro é antes de começar e os pontos
  // fecham depois que ela termina; fechar o jogo no meio
  // continua sendo abandono pelo aviso do pagehide e pela
  // pendência salva ao reabrir.
  useEffect(() => {
    const onPageHide = () => {
      // partida decidida mas ainda não confirmada pelo servidor
      // (saiu pelo Sair, terminou ou rival saiu): manda o
      // desfecho salvo, pra fechar o jogo não desfazer nada
      const saved = loadRankedPending();
      if (saved?.matchId && saved.outcome) {
        if (saved.outcome === "forfeited") {
          void api.forfeitRankedMatch(rankedArgs(saved)).catch(() => {});
        } else {
          void api
            .resolveRankedMatch({ ...rankedArgs(saved), outcome: saved.outcome })
            .catch(() => {});
        }
        return;
      }
      const pending = rankedMatchRef.current;
      if (!pending?.matchId) return;
      if (pointsAwardedRef.current || forfeitedRef.current) return;
      // fechamento fora de partida não conta derrota: ainda na
      // busca/entrada/contagem, placar já decidido ou fora da
      // tela da partida cancela o registro sem contar nada
      const playingOnline =
        pending.kind === "online" &&
        screenRef.current === "online" &&
        (phaseRef.current === "play" || phaseRef.current === "roundEnd") &&
        scoresRef.current.me < WIN_SCORE &&
        scoresRef.current.opp < WIN_SCORE;
      const playingBot =
        pending.kind === "bot" &&
        screenRef.current === "bot" &&
        Date.now() - rankedStartedAtRef.current >= 3400;
      if (!rankedActiveRef.current || (!playingOnline && !playingBot)) {
        saveRankedPending({ ...pending, outcome: "cancelled" });
        void api
          .resolveRankedMatch({ ...rankedArgs(pending), outcome: "cancelled" })
          .catch(() => {});
        return;
      }
      void api.forfeitRankedMatch(rankedArgs(pending)).catch(() => {});
    };
    const handleHeartbeatResult = (res: {
      ok: boolean;
      status: string;
      delta: number;
      points: number;
      xp?: number;
      xpGain?: number;
    }) => {
      const pending = rankedMatchRef.current;
      if (!pending?.matchId) return;
      if (!res.ok) {
        // registro não chegou no servidor (rede falhou no começo):
        // registra de novo pra o abandono continuar valendo
        void api.startRankedMatch(rankedArgs(pending)).catch(() => {});
        return;
      }
      if (res.status === "forfeited" && !pointsAwardedRef.current) {
        // ficou fora tempo demais: o servidor já descontou a
        // derrota. Mostra o aviso com a pontuação nova e sai.
        pointsAwardedRef.current = true;
        forfeitedRef.current = true;
        rankedMatchRef.current = null;
        rankedActiveRef.current = false;
        saveRankedPending(null);
        adoptServerPoints(res.points, res.delta, res.xp, res.xpGain);
        showForfeitMsg(
          { delta: res.delta, total: res.points },
          rankOf(res.points - res.delta).label,
          true,
        );
        exitMatchRef.current();
      }
    };
    const sendHeartbeat = (hidden: boolean) => {
      const pending = rankedMatchRef.current;
      // contra o Bot é 100% local: nenhum sinal de vida (nem
      // marca de segundo plano) durante a partida
      if (!pending?.matchId || pending.kind === "bot") return;
      if (!rankedActiveRef.current) return;
      if (pointsAwardedRef.current || forfeitedRef.current) return;
      void api
        .rankedHeartbeat({ matchId: pending.matchId, token: tokenRef.current, hidden })
        .then(handleHeartbeatResult)
        .catch(() => {});
    };
    const onVisibility = () => {
      const pending = rankedMatchRef.current;
      if (!pending?.matchId || pending.kind === "bot") return;
      if (!rankedActiveRef.current) return;
      if (pointsAwardedRef.current || forfeitedRef.current) return;
      if (document.hidden) {
        void api
          .rankedHeartbeat({
            matchId: pending.matchId,
            token: tokenRef.current,
            hidden: true,
          })
          .catch(() => {});
      } else {
        sendHeartbeat(false);
      }
    };
    const id = window.setInterval(() => {
      if (!document.hidden) sendHeartbeat(false);
    }, 10_000);
    // voltou pra mesma página depois do pagehide na contagem
    // (o registro foi cancelado sem contar nada): a partida
    // continua valendo com registro novo, sem derrota fantasma
    const onPageShow = () => {
      const saved = loadRankedPending();
      const pending = rankedMatchRef.current;
      if (
        saved?.outcome === "cancelled" &&
        pending?.matchId &&
        saved.matchId === pending.matchId &&
        (screenRef.current === "online" || screenRef.current === "bot") &&
        !pointsAwardedRef.current &&
        !forfeitedRef.current
      ) {
        registerRankedMatch({ ...pending, matchId: newRankedMatchId() });
      }
    };
    window.addEventListener("pagehide", onPageHide);
    window.addEventListener("pageshow", onPageShow);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.clearInterval(id);
      window.removeEventListener("pagehide", onPageHide);
      window.removeEventListener("pageshow", onPageShow);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [rankedArgs, adoptServerPoints, showForfeitMsg, registerRankedMatch]);
  // Sair da partida pede confirmação: toque acidental não encerra o jogo
  const [confirmExit, setConfirmExit] = useState(false);
  // menu compacto da partida (ícone de pausa no canto): abre
  // Continuar/Sair sem o botão grande de sair na tela. No
  // online e na Ranqueada ele NÃO pausa nada — a partida
  // continua rolando atrás do menu; só treino/Duo/X1 Local
  // (100% neste aparelho, sem rank) congelam de verdade.
  const [pauseOpen, setPauseOpen] = useState(false);
  const confirmTimerRef = useRef<number | null>(null);
  const exitTap = (action: () => void) => {
    unlockAudio();
    if (!confirmExit) {
      setConfirmExit(true);
      if (confirmTimerRef.current !== null) clearTimeout(confirmTimerRef.current);
      // tempo de ler o aviso (na ranqueada ele diz quantos pontos perde)
      confirmTimerRef.current = window.setTimeout(() => setConfirmExit(false), 4000);
      return;
    }
    setConfirmExit(false);
    action();
  };
  useEffect(() => {
    setConfirmExit(false);
    setPauseOpen(false);
  }, [screen]);
  // tela final/rival saiu fecha o menu da partida: ele nunca
  // fica por cima do VITÓRIA!/DERROTA! nem da revanche
  useEffect(() => {
    if (showEnd || botEnd !== null || localEnd !== null || oppLeft) {
      setPauseOpen(false);
    }
  }, [showEnd, botEnd, localEnd, oppLeft]);
  // pausa de verdade só fora do online/ranqueada (ver Game.setPaused)
  useEffect(() => {
    const offlinePause =
      screen === "local" || (screen === "bot" && !botRanked);
    gameRef.current?.setPaused(pauseOpen && offlinePause);
  }, [pauseOpen, screen, botRanked]);

  // Botão ⛶ (tela cheia): tenta a tela cheia de verdade; se o app
  // bloquear (dentro da janelinha dele ela é recusada), expande a
  // arena pra ocupar toda a área disponível, sem aviso na tela.
  // Tocar de novo sai/voltar ao normal.
  const rootRef = useRef<HTMLDivElement | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [nativeFs, setNativeFs] = useState(false);
  useEffect(() => {
    const onFsChange = () => setNativeFs(!!nativeFullscreenElement());
    document.addEventListener("fullscreenchange", onFsChange);
    document.addEventListener("webkitfullscreenchange", onFsChange);
    return () => {
      document.removeEventListener("fullscreenchange", onFsChange);
      document.removeEventListener("webkitfullscreenchange", onFsChange);
    };
  }, []);
  // o modo expandido vale pro jogo atual e pros próximos (revanche no mesmo celular,
  // trocar de modo): reaplica a cada render, o Game ignora se já está
  useEffect(() => {
    gameRef.current?.setExpanded(expanded);
  });
  const fsActive = expanded || nativeFs;
  const toggleFullscreen = async () => {
    unlockAudio();
    if (nativeFullscreenElement()) {
      await exitNativeFullscreen();
      setNativeFs(false);
      return;
    }
    if (expanded) {
      setExpanded(false);
      gameRef.current?.setExpanded(false);
      return;
    }
    const ok = await requestNativeFullscreen(rootRef.current);
    if (ok) {
      setNativeFs(true);
      return;
    }
    // o app bloqueou a tela cheia de verdade: expande o que dá
    setExpanded(true);
    gameRef.current?.setExpanded(true);
    try {
      window.scrollTo(0, 1);
    } catch {
      /* ok */
    }
  };

  // Durante a partida (online ou robô): sem barra/menu do celular, sem
  // gesto de voltar saindo do jogo e sem recarregar sem querer.
  useEffect(() => {
    if (screen === "menu") return;
    // entrada extra no histórico: o gesto/botão de voltar cai aqui e fica
    try {
      history.pushState({ bravoGuard: true }, "");
    } catch {
      /* ok */
    }
    const onPop = () => {
      // voltar no meio da ranqueada é sair dela: perde os pontos
      // de derrota igual ao botão Sair e volta pro menu com o aviso
      if (
        rankedActiveRef.current &&
        rankedMatchRef.current?.matchId &&
        !pointsAwardedRef.current &&
        !forfeitedRef.current
      ) {
        exitMatchRef.current();
        return;
      }
      try {
        history.pushState({ bravoGuard: true }, "");
      } catch {
        /* ok */
      }
      goFullscreen();
    };
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "F5" || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "r")) {
        e.preventDefault();
      }
    };
    const block = (e: Event) => e.preventDefault();
    // Nada de pedir tela cheia no meio do toque: quando a tela cheia
    // entra, o Android cancela o toque ativo (pointercancel) e o
    // arrasto do joystick morre — o soldado não anda. Tela cheia só
    // nos toques de botão (JOGAR, criar/entrar, ⛶), nunca no gameplay.
    window.addEventListener("popstate", onPop);
    window.addEventListener("beforeunload", onBeforeUnload);
    window.addEventListener("keydown", onKey);
    document.addEventListener("contextmenu", block);
    document.addEventListener("gesturestart", block);
    return () => {
      window.removeEventListener("popstate", onPop);
      window.removeEventListener("beforeunload", onBeforeUnload);
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("contextmenu", block);
      document.removeEventListener("gesturestart", block);
    };
  }, [screen]);

  const roomRef = useRef<RoomInfo | null>(null);
  const eventQueueRef = useRef<NetEvent[]>([]);
  const lastSeqRef = useRef(0);
  const syncInFlightRef = useRef(0);
  const failCountRef = useRef(0);
  // quando a sequência de falhas do sync começou: o aviso "Sem
  // conexão" só aparece com falha sustentada, não em soluço rápido
  const failSinceRef = useRef(0);
  const endTimerRef = useRef<number | null>(null);

  const pickWeapon = (w: WeaponId) => {
    setWeapon(w);
    try {
      updateSettings({ weapon: w });
    } catch {
      /* ok */
    }
  };

  // Personagens: tocar num visual equipa ele — um só por
  // vez. Soldado/animal/Ninja guardam o desenho no
  // personagem e tiram a Dourada; o Rei Dourado guarda a
  // skin Dourada (e o desenho volta pro Soldado Bravo, que
  // é quem aparece se cair abaixo do Mestre).
  const pickVisual = (visual: Visual) => {
    try {
      if (visual.id === "dourada") {
        setCharacter("soldado");
        setSkin("dourada");
        updateSettings({ character: "soldado", skin: "dourada" });
        return;
      }
      setCharacter(visual.preview);
      setSkin("padrao");
      updateSettings({ character: visual.preview, skin: "padrao" });
    } catch {
      /* ok */
    }
  };

  const pickRedCharacter = (c: CharacterId) => {
    setRedCharacter(c);
    try {
      updateSettings({ redCharacter: c });
    } catch {
      /* ok */
    }
  };

  const destroyGame = useCallback(() => {
    gameRef.current?.destroy();
    gameRef.current = null;
  }, []);

  // No menu quem aparece é o papel de parede, então não roda jogo
  // atrás dele: economiza bateria/CPU do celular e não trava os
  // timers da busca de partida. O jogo nasce ao entrar num modo.
  const startBackdrop = useCallback(() => {
    destroyGame();
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    // pinta no tom da arena em vez de limpar: clearRect num
    // canvas sem alfa vira preto, e preto atrás do menu pode
    // aparecer como piscada na troca de tela
    if (canvas && ctx) {
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = "#0b1020";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.restore();
    }
  }, [destroyGame]);

  const pickArena = (a: ArenaId) => {
    setArena(a);
    try {
      updateSettings({ arena: a });
    } catch {
      /* ok */
    }
    if (screen === "menu") startBackdrop();
  };

  const pickFps = (fps: FpsCap) => {
    setFpsCap(fps);
    try {
      updateSettings({ fps });
    } catch {
      /* ok */
    }
    if (screen === "menu") startBackdrop();
  };

  const pickGraphics = (mode: GraphicsMode) => {
    setGraphics(mode);
    try {
      updateSettings({ graphics: mode });
    } catch {
      /* ok */
    }
    // vale na hora: se tiver partida rodando, o jogo troca o
    // visual sem reiniciar; no menu, só limpa o fundo
    gameRef.current?.setGraphics(mode);
    if (screen === "menu") startBackdrop();
  };

  const pickMusic = (on: boolean) => {
    setMusicOn(on);
    try {
      updateSettings({ musicOn: on });
    } catch {
      /* ok */
    }
  };

  const pickShowFps = (show: boolean) => {
    setShowFps(show);
    try {
      updateSettings({ showFps: show });
    } catch {
      /* ok */
    }
  };

  // trilha sonora: menu nas telas de menu (e esperando o amigo na
  // sala / tela de fim), ação durante a partida
  useEffect(() => {
    const inMenu =
      screen === "menu" ||
      (screen === "online" && phase === "waiting") ||
      botEnd !== null ||
      localEnd !== null ||
      showEnd;
    setMusic(!musicOn ? null : inMenu ? "menu" : "match");
  }, [screen, phase, botEnd, localEnd, showEnd, musicOn]);

  // Música do menu sem botão: tenta o autoplay audível já na
  // abertura e de novo nos primeiros segundos (e ao voltar pro
  // app). Onde o celular bloqueia som antes de qualquer toque,
  // o primeiro toque natural libera na hora — entrar no perfil
  // chama startMenuMusicFromTap síncrono no toque, e
  // qualquer toque no menu passa por estes ouvintes. Os
  // ouvintes ficam pra sempre: também retomam a música quando
  // volta pro jogo depois de uma interrupção (ligação, trocar de app).
  useEffect(() => {
    const tryAutoplay = () => unlockAudio(false);
    const tryGesture = () => unlockAudio(true);
    tryAutoplay();
    const retries = [150, 500, 1200, 2500, 5000].map((ms) =>
      window.setTimeout(tryAutoplay, ms),
    );
    const opts: AddEventListenerOptions = { capture: true, passive: true };
    window.addEventListener("pointerdown", tryGesture, opts);
    window.addEventListener("pointerup", tryGesture, opts);
    window.addEventListener("touchstart", tryGesture, opts);
    window.addEventListener("touchend", tryGesture, opts);
    window.addEventListener("click", tryGesture, opts);
    window.addEventListener("keydown", tryGesture, opts);
    window.addEventListener("focus", tryAutoplay);
    window.addEventListener("pageshow", tryAutoplay);
    document.addEventListener("visibilitychange", tryAutoplay);
    return () => {
      retries.forEach((t) => clearTimeout(t));
      window.removeEventListener("pointerdown", tryGesture, opts);
      window.removeEventListener("pointerup", tryGesture, opts);
      window.removeEventListener("touchstart", tryGesture, opts);
      window.removeEventListener("touchend", tryGesture, opts);
      window.removeEventListener("click", tryGesture, opts);
      window.removeEventListener("keydown", tryGesture, opts);
      window.removeEventListener("focus", tryAutoplay);
      window.removeEventListener("pageshow", tryAutoplay);
      document.removeEventListener("visibilitychange", tryAutoplay);
    };
  }, []);

  useEffect(() => {
    startBackdrop();
    return () => destroyGame();
    // só na montagem: o fundo do menu é a arena parada
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const enterOnline = useCallback(
    (info: RoomInfo) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      destroyGame();
      roomRef.current = info;
      setRoom(info);
      setSavedRoom(info);
      try {
        savedGame.room = info;
      } catch {
        /* ok */
      }
      lastSeqRef.current = 0;
      eventQueueRef.current = [];
      failCountRef.current = 0;
      failSinceRef.current = 0;
      setPhase(info.matched || info.slot === 1 ? "countdown" : "waiting");
      setScores({ me: 0, opp: 0 });
      setWinnerMe(null);
      setShowEnd(false);
      setOppLeft(false);
      setEmojiOpen(false);
      setOppName(null);
      setOppVerified(false);
      setOppOnline(info.slot === 1);
      setConnLost(false);
      setCopied(false);
      setCopyFailed(false);
      pointsAwardedRef.current = false;
      forfeitedRef.current = false;
      setPointsResult(null);
      // ranqueada da busca: registra no servidor na hora em que
      // começa, pra fechar o jogo de qualquer jeito no meio
      // descontar a derrota mesmo sem voltar pro menu. Sala por
      // código é amistosa, não registra nada.
      if (info.matched) {
        const current = rankedMatchRef.current;
        if (!(current?.kind === "online" && current.code === info.code)) {
          // reconexão na mesma sala (reabriu o jogo e voltou):
          // reaproveita o registro da mesma partida, sem criar
          // outro — reconectar não conta derrota nem partida nova
          const saved = loadRankedPending();
          const reuse =
            saved?.kind === "online" &&
            saved.code === info.code &&
            !saved.outcome &&
            saved.matchId
              ? saved.matchId
              : newRankedMatchId();
          registerRankedMatch({
            kind: "online",
            code: info.code,
            slot: info.slot,
            matchId: reuse,
          });
        }
      } else {
        rankedMatchRef.current = null;
        rankedActiveRef.current = false;
      }
      const game = new Game(canvas, {
        mode: "online",
        localSlot: info.slot,
        // rival já na sala: contagem (HUD/botões na hora, sem
        // esperar o 1º sync); sala criada: espera o amigo entrar
        initialPhase: info.matched || info.slot === 1 ? "countdown" : "waiting",
        // barrinha mostra o nome do perfil do jogador (não "VOCÊ");
        // o nome do rival real chega pelo sync (setOppName)
        myName: playerNameRef.current,
        myVerified: myVerifiedRef.current,
        myReward: rewardForPoints(pointsRef.current ?? START_POINTS),
        myCharacter: resolveLoadout(character, skin, pointsRef.current ?? START_POINTS, onlineWins).character,
        mySkin: resolveLoadout(character, skin, pointsRef.current ?? START_POINTS, onlineWins).skin,
        weapon,
        fpsCap,
        graphics,
        showFps,
        controls: controlsLayout,
        controlsOpacity,
        arena: info.arena ?? arena,
        onEvent: (ev) => {
          eventQueueRef.current.push(ev);
          // tiro/escudo/granada/emoji já aconteceu na minha tela
          // no toque (predição local) e sai pro servidor na hora,
          // sem esperar o próximo tique do sync — e sem carregar
          // posição junto se ela acabou de ir (teto de 20x/s)
          syncNowRef.current?.();
        },
        // kit médico: a cura já valeu na minha tela no toque; o
        // aviso só adianta o próximo snapshot pro rival ver a
        // vida subindo sem esperar o relógio (respeitando o
        // teto de 20 posições/s)
        onLocalAction: () => syncNowRef.current?.(),
      });
      gameRef.current = game;
      game.start();
      setScreen("online");
    },
    [destroyGame, weapon, character, skin, fpsCap, graphics, showFps, arena, controlsLayout, controlsOpacity, registerRankedMatch],
  );

  const backToMenu = useCallback(() => {
    roomRef.current = null;
    rankedMatchRef.current = null;
    rankedActiveRef.current = false;
    setRoom(null);
    setScreen("menu");
    setMenuView("home");
    setBotEnd(null);
    setBotRanked(false);
    setLocalEnd(null);
    setShowEnd(false);
    setEmojiOpen(false);
    setPhase("menu");
    startBackdrop();
    // perda de abandono que ficou devendo desconta ao voltar pro
    // menu, com o aviso e a pontuação nova já descontada
    applyOwedForfeit();
  }, [startBackdrop, applyOwedForfeit]);

  // ---------- sincronização com o servidor ----------
  useEffect(() => {
    if (screen !== "online") return;
    resetPing();
    let cancelled = false;
    // número de cada sincronização enviada (base no relógio pra
    // partida nova sempre ter número maior que a anterior): com
    // até 4 pedidos em voo ao mesmo tempo, resposta que chega
    // atrasada não volta o rival/placar pra trás, e o servidor
    // ignora snapshot velho que chegou depois do novo
    let sendSeq = Date.now();
    let appliedSeq = 0;
    let lastUrgentAt = 0;
    // posição no máximo 20x/s: snapshot só sai se já passaram
    // 50ms do último enviado. Evento urgente (tiro/escudo/
    // granada/emoji) sai na hora mesmo assim — só vai sem
    // snapshot junto quando a posição acabou de ir, porque o
    // rival já tem ela e mandar de novo só pesava na rede.
    let lastSnapshotAt = 0;
    // nome só vai quando muda (primeiro sync da sala): repetir
    // o mesmo nome 20x/s era dado à toa em todo pedido
    let lastNameSent: string | null = null;
    const tick = async (urgent = false) => {
      const info = roomRef.current;
      const game = gameRef.current;
      if (!info || !game) return;
      const nowMs = performance.now();
      const snapshotDue = nowMs - lastSnapshotAt >= 50;
      const queued = eventQueueRef.current;
      // morte precisa do snapshot junto (é ele que confirma a
      // vida zerada pro servidor valer o ponto): se a posição
      // acabou de ir, espera o próximo slot de 50ms em vez de
      // mandar posição extra — o relógio de quadros chama de
      // novo assim que liberar, atraso invisível no fim do round
      if (
        !snapshotDue &&
        queued.some((ev) => ev.type === "death")
      ) {
        return;
      }
      if (!snapshotDue && queued.length === 0) return;
      // até 4 pedidos em voo no ritmo normal (servidor longe, ping
      // ~300ms: com só 2 em voo a posição do rival só renovava a
      // cada ~150ms e a partida parecia atrasada; o encanamento
      // cheio entrega snapshot novo a cada ~75ms, e resposta velha
      // é descartada pelo número do sync). Evento urgente
      // (tiro/escudo/granada) pode abrir um 5º pra não ficar
      // preso atrás de syncs de posição, com respiro de 25ms
      // entre urgentes pra rajada não virar enxurrada. O respiro
      // só perfil quando o pedido sai de verdade: pedido barrado
      // por voo cheio tenta de novo no quadro seguinte.
      if (syncInFlightRef.current >= (urgent ? 5 : 4)) return;
      if (urgent && nowMs - lastUrgentAt < 25) return;
      if (urgent) lastUrgentAt = nowMs;
      syncInFlightRef.current += 1;
      const mySeq = ++sendSeq;
      const events = eventQueueRef.current.splice(0, 40);
      const sentAt = performance.now();
      const includeSnapshot = snapshotDue;
      if (includeSnapshot) lastSnapshotAt = nowMs;
      const nameNow = playerNameRef.current;
      const sendName = nameNow !== lastNameSent;
      if (sendName) lastNameSent = nameNow;
      try {
        const res = await api.sync({
          code: info.code,
          slot: info.slot,
          token: tokenRef.current,
          snapshot: includeSnapshot ? game.getSnapshot() : null,
          name: sendName ? nameNow : "",
          events,
          lastSeq: lastSeqRef.current,
          seq: mySeq,
        });
        if (cancelled) return;
        if (!res.ok) {
          // o servidor respondeu: conexão existe (sala acabou ou
          // saiu dela) — não é "sem conexão", não acende o aviso
          failCountRef.current = 0;
          failSinceRef.current = 0;
          setConnLost(false);
          return;
        }
        // ida e volta deste sync: estima o relógio do servidor
        // no setRoomState (o ping da tela é medido à parte)
        const rttMs = performance.now() - sentAt;
        failCountRef.current = 0;
        failSinceRef.current = 0;
        setConnLost(false);
        // eventos novos entram sempre (cada um uma vez só, pelo
        // seq dele); o resto do estado só vale se esta resposta
        // não for mais velha que uma já aplicada
        const freshEvents = res.events.filter((ev) => ev.seq > lastSeqRef.current);
        lastSeqRef.current = Math.max(lastSeqRef.current, res.lastSeq);
        const stale = mySeq < appliedSeq;
        if (!stale) {
          appliedSeq = mySeq;
          game.setArena(res.arena);
        setRoom((prev) =>
          prev && prev.arena !== res.arena ? { ...prev, arena: res.arena } : prev,
        );
        game.setRoomState(
          {
            phase: res.phase,
            round: res.round,
            score0: res.score0,
            score1: res.score1,
            phaseAt: res.phaseAt,
            serverNow: res.serverNow,
            winner: res.winner,
          },
          rttMs,
        );
        if (res.opponentName) {
          game.setOppName(res.opponentName);
          setOppName((prev) => (prev === res.opponentName ? prev : res.opponentName));
        }
        // selo do rival (e o meu) provados pelo servidor na sala
        game.setOppVerified(res.opponentVerified);
        setOppVerified((prev) =>
          prev === res.opponentVerified ? prev : res.opponentVerified,
        );
        if (res.myVerified !== myVerifiedRef.current) {
          applyMyVerified(res.myVerified);
          game.setMyVerified(res.myVerified);
        }
          if (res.opponent) game.applyOpponentSnapshot(res.opponent, res.opponentAt);
        }
        for (const ev of freshEvents) {
          if (ev.slot === info.slot) continue;
          if (ev.type === "leave") {
            setOppLeft(true);
            // rival abandonou primeiro: quem ficou não perde ponto
            // nenhum ao sair, nem fechando o jogo depois disso —
            // o registro da ranqueada fecha como cancelado
            if (info.matched) cancelRankedMatch();
          } else game.applyEvent(ev);
        }
        if (stale) return;
        setPhase(res.phase);
        setScores((prev) => {
          const me = info.slot === 0 ? res.score0 : res.score1;
          const opp = info.slot === 0 ? res.score1 : res.score0;
          return prev.me === me && prev.opp === opp ? prev : { me, opp };
        });
        setOppOnline(res.opponentOnline);
        if (res.phase === "matchEnd" && res.winner !== null) {
          setWinnerMe(res.winner === info.slot);
          // rank só na busca online: sala por código é amistoso.
          // Quem já abandonou pelo Sair já perdeu a derrota: o fim
          // que chega atrasado não perfil ponto de novo
          if (info.matched && !forfeitedRef.current) {
            awardPoints(res.winner === info.slot);
          }
          if (endTimerRef.current === null) {
            endTimerRef.current = window.setTimeout(() => setShowEnd(true), 1700);
          }
        } else {
          // partida nova pode render pontos de novo (menos a que
          // acabou de ser abandonada pelo botão Sair)
          if (!forfeitedRef.current) pointsAwardedRef.current = false;
          setShowEnd(false);
          if (endTimerRef.current !== null) {
            clearTimeout(endTimerRef.current);
            endTimerRef.current = null;
          }
        }
      } catch {
        // devolve os eventos pra fila: tiro/escudo não pode se perder
        eventQueueRef.current = [...events, ...eventQueueRef.current].slice(0, 80);
        // nome não chegou: manda de novo no próximo sync
        if (sendName) lastNameSent = null;
        // aviso só com falha sustentada (3+ falhas ao longo de
        // 2,5s+): soluço rápido da rede não pisca "Sem conexão"
        // na tela no meio da luta
        if (failCountRef.current === 0) failSinceRef.current = performance.now();
        failCountRef.current += 1;
        if (
          failCountRef.current >= 3 &&
          performance.now() - failSinceRef.current >= 2500
        ) {
          setConnLost(true);
        }
      } finally {
        syncInFlightRef.current = Math.max(0, syncInFlightRef.current - 1);
      }
    };
    // relógio de quadros (requestAnimationFrame), igual ao jogo:
    // timer comum (setInterval) pode ficar congelado no WebView do
    // celular e a sincronização pararia no meio da partida.
    // Posição no máximo 20x/s (a cada 50ms), com até 4 pedidos
    // em voo pra rede lenta não travar a atualização do rival.
    let raf = 0;
    let lastTickAt = 0;
    const frame = (now: number) => {
      // evento esperando na fila (urgente barrado pelo respiro
      // ou por voo cheio, morte esperando o slot da posição):
      // tenta a cada quadro, o tick decide se já pode sair
      if (eventQueueRef.current.length > 0) {
        void tick(true);
        raf = requestAnimationFrame(frame);
        return;
      }
      // lutando/contando/fim de rodada: posição a cada 50ms
      // (20x/s, o teto) sempre — espaçar pra 65–85ms com ping
      // alto só somava atraso na posição do rival; quem segura
      // o encanamento é o teto de pedidos em voo no tick, e
      // resposta velha é descartada pelo número do sync.
      // Esperando o rival ou na tela final ninguém se mexe:
      // 250ms basta.
      const ph = phaseRef.current;
      const every = ph === "waiting" || ph === "matchEnd" ? 250 : 50;
      if (now - lastTickAt >= every) {
        lastTickAt = now;
        void tick();
      }
      raf = requestAnimationFrame(frame);
    };
    syncNowRef.current = () => void tick(true);
    raf = requestAnimationFrame(frame);
    void tick();
    return () => {
      cancelled = true;
      syncNowRef.current = null;
      cancelAnimationFrame(raf);
    };
  }, [screen, resetPing]);

  // ping na tela: ação leve (sem banco) a cada 3s na partida
  // (1,5s na busca) — medir mais seguido só disputava a rede
  // com o sync da luta
  // online e já durante a busca — a busca aquece a conexão e o
  // chip abre na partida com o valor de verdade. A 1ª chamada
  // de cada vez é só aquecimento (conexão fria demora mais e
  // não é o ping da partida). Contra o Bot NÃO mede nada: a
  // partida roda 100% neste aparelho, sem rede, e o chip fica
  // fixo em Ping 0ms (localPingChip).
  useEffect(() => {
    const inMatch = screen === "online";
    if (!inMatch) return;
    resetPing();
    let cancelled = false;
    let inFlight = false;
    let warmed = false;
    const measure = async () => {
      if (inFlight) return;
      inFlight = true;
      const sentAt = performance.now();
      try {
        await api.ping({});
        if (!cancelled) {
          if (warmed) notePing(performance.now() - sentAt);
          warmed = true;
        }
      } catch {
        // sem resposta: o indicador fica no último valor
      } finally {
        inFlight = false;
      }
    };
    void measure();
    const id = window.setInterval(() => void measure(), inMatch ? 3000 : 1500);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [screen, notePing, resetPing]);

  // ---------- ranking global ----------
  // no menu, quem já entrou no ranking manda nome + pontos pro
  // servidor ao abrir e a cada minuto: mantém a tabela em dia e
  // conta como "online agora" pros outros jogadores
  useEffect(() => {
    if (screen !== "menu") return;
    const tick = () => {
      // abandono devendo ou desfecho que não chegou no servidor:
      // tenta de novo até descontar/fechar de verdade
      applyOwedForfeit();
      const retry = rankedRetryRef.current;
      if (retry) {
        void settleRankedOnServer(retry.action, retry.pending, retry.outcome).then(
          (res) => {
            if (res?.ok && res.status === "forfeited" && retry.action === "resolve") {
              showForfeitMsg(
                { delta: res.delta, total: res.points },
                rankOf(res.points - res.delta).label,
                true,
              );
            }
          },
        );
      }
      // na tela de Entrar/Criar Conta nada sincroniza ainda:
      // só depois de entrar o nome/pontos vão pro servidor
      if (!playerName || profileState !== "in") return;
      void syncProfile(playerName, pointsRef.current ?? START_POINTS);
      saveProfilePoints(pointsRef.current ?? START_POINTS);
    };
    tick();
    const id = window.setInterval(tick, 15_000);
    // internet voltou: sincroniza resultado pendente e perfil
    // na hora, sem esperar o próximo ciclo
    window.addEventListener("online", tick);
    return () => {
      window.clearInterval(id);
      window.removeEventListener("online", tick);
    };
  }, [screen, playerName, profileState, syncProfile, saveProfilePoints, applyOwedForfeit, settleRankedOnServer, showForfeitMsg]);

  const refreshLeaderboard = useCallback(async () => {
    setRankBusy(true);
    setRankError("");
    try {
      if (playerNameRef.current && !rankedGateRef.current) {
        const res = await syncProfile(playerNameRef.current, pointsRef.current ?? START_POINTS);
        if (!res) throw new Error("sync");
      } else {
        const board = await api.getLeaderboard({ token: tokenRef.current });
        setLeaderboard(board);
        const meEntry = board.players.find((pl) => pl.me);
        if (
          meEntry &&
          meEntry.name.trim().toLowerCase() ===
            playerNameRef.current.trim().toLowerCase()
        ) {
          applyProfileXp(board.myXp);
          applyOnlineRecord(board.myWins, board.myLosses, board.myCountry);
        }
      }
    } catch {
      setRankError("Sem conexão com o servidor. Confere a internet e toca em Atualizar!");
    } finally {
      setRankBusy(false);
    }
  }, [syncProfile, applyProfileXp, applyOnlineRecord]);

  // abrir o Top Regional ou o perfil já busca os dados mais
  // novos do servidor (tabela, vitórias/derrotas e país)
  useEffect(() => {
    if (
      screen === "menu" &&
      (menuView === "ranking" || menuView === "profile")
    )
      void refreshLeaderboard();
  }, [screen, menuView, refreshLeaderboard]);

  // trocar o país do perfil: mostra na hora, guarda neste
  // aparelho e salva no perfil no servidor (vale em outro
  // celular); sem perfil ainda, o sync do perfil grava no
  // registro do jogador
  const pickCountry = useCallback(
    (code: string) => {
      if (!COUNTRIES.some(([c]) => c === code)) return;
      applyOnlineRecord(undefined, undefined, code);
      const proof = profileProof();
      void api
        .setCountry({
          token: tokenRef.current,
          country: code,
          ...(proof.profileKey ? { profileKey: proof.profileKey } : {}),
        })
        .then((res) => {
          if (!res.ok && playerNameRef.current && !rankedGateRef.current) {
            void syncProfile(
              playerNameRef.current,
              pointsRef.current ?? START_POINTS,
            );
          }
        })
        .catch(() => {
          /* sem rede agora: fica neste aparelho e o próximo sync grava */
        });
    },
    [profileProof, applyOnlineRecord, syncProfile],
  );

  // ---------- ID do jogador + amigos ----------
  // Meu ID, buscar pelo ID do amigo, pedido, aceitar/recusar
  // e remover: tudo no servidor, provado pela chave do
  // perfil. Sala X1 continua por código, como sempre.
  const loadFriends = useCallback(async (quiet = false) => {
    const proof = profileProof();
    if (!proof.profileKey) return;
    if (!quiet) setFriendsBusy(true);
    try {
      const res = await api.getFriends({ profileKey: proof.profileKey });
      if (res.ok) {
        setFriendsData(res);
        if (res.myPlayerId) setMyPlayerId(res.myPlayerId);
        if (!quiet) setFriendsError("");
      } else if (!quiet) {
        setFriendsError(res.error ?? "Não consegui carregar teus amigos agora.");
      }
    } catch {
      if (!quiet) {
        setFriendsError(
          "Sem conexão com o servidor pra carregar teus amigos. Confere a internet e toca em Atualizar!",
        );
      }
    } finally {
      if (!quiet) setFriendsBusy(false);
    }
  }, [profileProof]);

  // abrir a tela Amigos (ou o perfil, pro ID aparecer) busca
  // os dados mais novos; entrar na conta já busca em silêncio
  // pro selo de pedidos no lobby e pro ID no perfil
  useEffect(() => {
    if (screen === "menu" && menuView === "friends") void loadFriends();
    if (screen === "menu" && menuView === "profile" && !viewedProfile) {
      void loadFriends(true);
    }
  }, [screen, menuView, viewedProfile, loadFriends]);
  useEffect(() => {
    if (loggedIn && savedProfileKey) void loadFriends(true);
  }, [loggedIn, savedProfileKey, loadFriends]);

  // copiar ID: o teu (Meu Perfil/Amigos) ou o do jogador do
  // perfil aberto (v220) — mesmo botão, mesma confirmação
  const copyPlayerId = async (id: number | null = myPlayerId) => {
    if (!id) return;
    unlockAudio();
    const text = String(id);
    let ok = false;
    try {
      await navigator.clipboard.writeText(text);
      ok = true;
    } catch {
      try {
        const ta = document.createElement("textarea");
        ta.value = text;
        ta.setAttribute("readonly", "");
        ta.style.position = "fixed";
        ta.style.top = "0";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        ta.setSelectionRange(0, text.length);
        ok = document.execCommand("copy");
        document.body.removeChild(ta);
      } catch {
        ok = false;
      }
    }
    setCopiedPlayerId(ok ? id : null);
    setFriendsMsg(
      ok
        ? id === myPlayerId
          ? `ID ${text} copiado! Manda pro teu amigo te adicionar.`
          : `ID ${text} copiado!`
        : id === myPlayerId
          ? `Teu ID é ${text} — anota ele pra mandar pro teu amigo.`
          : `O ID dele é ${text} — anota aí.`,
    );
    window.setTimeout(() => setCopiedPlayerId(null), 2500);
  };

  // tocar num jogador em Amigos (busca, pedidos, lista) abre
  // o perfil dele com o ID e copiar (v220); tocar em você
  // mesmo abre o teu perfil
  const openFriendProfile = (card: FriendCard) => {
    unlockAudio();
    setFriendsMsg("");
    if (card.playerId === myPlayerId) {
      setViewedProfile(null);
    } else {
      setViewedProfile({
        name: card.name,
        points: card.points,
        verified: card.verified,
        wins: card.wins,
        losses: card.losses,
        country: card.country,
        level: card.level,
        playerId: card.playerId,
        position: null,
        returnTo: "friends",
      });
    }
    setMenuView("profile");
  };

  const searchFriend = async () => {
    const digits = friendIdDraft.replace(/\D/g, "");
    if (!digits) {
      setFriendsError("Digita o ID do teu amigo pra buscar ele.");
      setFriendSearch(null);
      return;
    }
    const proof = profileProof();
    if (!proof.profileKey) {
      setFriendsError("Entra na tua conta pra buscar um amigo pelo ID.");
      return;
    }
    unlockAudio();
    setFriendActionBusy(true);
    setFriendsError("");
    setFriendsMsg("");
    try {
      const res = await api.searchPlayerById({
        profileKey: proof.profileKey,
        playerId: Number(digits),
      });
      setFriendSearch(res.player ? res : null);
      if (!res.ok) setFriendsError(res.error ?? "Não achei esse ID.");
    } catch {
      setFriendSearch(null);
      setFriendsError("Sem conexão com o servidor. Confere a internet e tenta de novo!");
    } finally {
      setFriendActionBusy(false);
    }
  };

  const friendAction = async (
    run: (profileKey: string) => Promise<FriendSearch>,
    doneMsg: (res: FriendSearch) => string,
  ) => {
    const proof = profileProof();
    if (!proof.profileKey || friendActionBusy) return;
    unlockAudio();
    setFriendActionBusy(true);
    setFriendsError("");
    setFriendsMsg("");
    try {
      const res = await run(proof.profileKey);
      if (res.ok) {
        setFriendsMsg(doneMsg(res));
        if (friendSearch?.player?.playerId === res.player?.playerId) {
          setFriendSearch(res);
        }
        await loadFriends(true);
      } else {
        setFriendsError(res.error ?? "Não consegui fazer isso agora. Tenta de novo!");
        if (res.player) setFriendSearch(res);
      }
    } catch {
      setFriendsError("Sem conexão com o servidor. Confere a internet e tenta de novo!");
    } finally {
      setFriendActionBusy(false);
    }
  };

  // ---------- conta do jogador (nome + senha) ----------
  // o nome vem da conta: não tem campo de nome solto na tela online
  // ajustes guardados no perfil (arma, arena, FPS, gráficos,
  // música, layout/transparência dos botões) voltam ao entrar
  const applyProfileSettings = useCallback(() => {
    setWeapon(settings.weapon);
    setRedWeapon(settings.redWeapon);
    setFpsCap(settings.fps);
    setGraphics(settings.graphics);
    setShowFps(settings.showFps);
    setMusicOn(settings.musicOn);
    setArena(settings.arena);
    setDifficulty(settings.difficulty);
    setControlsLayout(loadControlsLayout());
    setControlsOpacity(loadControlsOpacity());
    setCharacter(loadCharacter("character"));
    setRedCharacter(loadCharacter("redCharacter"));
    setSkin(loadSkin());
  }, []);
  // adota nome/pontos/chave do perfil vindos do servidor (conta
  // nova criada, entrada com nome+senha ou sessão salva
  // conferida na abertura): abre o menu e guarda a sessão
  // neste celular pra reabrir direto, sem apagar os outros
  // perfis salvos aqui
  const adoptProfile = useCallback(
    (
      name: string,
      rawTotal: number,
      profileKey: string,
      verified: boolean,
      stats?: {
        xp?: number;
        wins?: number;
        losses?: number;
        country?: string;
        playerId?: number | null;
      },
      // conta que já existia (entrou/reabriu), não conta nova:
      // só nela vale a trava contra snapshot velho abaixo
      existingAccount = false,
    ) => {
      let total = normalizePoints(rawTotal);
      let adoptedStats = stats;
      // Trava contra cópia velha ao reentrar (v215): se o
      // servidor devolver esta conta atrás em TUDO do
      // progresso que este aparelho já viu ela ter (pontos,
      // XP, vitórias e derrotas), é snapshot antigo do
      // espelho — vale o progresso provado daqui, que sobe
      // de volta pelo sync/save logo abaixo e no relógio do
      // menu. Derrota de verdade em outro aparelho não cai
      // aqui: ela derruba os pontos mas sobe derrotas/XP,
      // então não está atrás em tudo e o servidor manda.
      if (existingAccount && stats) {
        const cached = loadProgressCache(name);
        const fromServer = {
          points: total,
          xp: Math.max(0, Math.floor(stats.xp ?? 0)),
          wins: Math.max(0, Math.floor(stats.wins ?? 0)),
          losses: Math.max(0, Math.floor(stats.losses ?? 0)),
        };
        if (cached && progressIsStaleCopy(fromServer, cached)) {
          total = normalizePoints(cached.points);
          adoptedStats = {
            ...stats,
            xp: cached.xp,
            wins: cached.wins,
            losses: cached.losses,
          };
        }
      }
      profileReadyRef.current = true;
      // total adotado é o vigente: salvamento enfileirado de antes
      // de entrar não pode sobrescrever ele depois
      pendingProfileSaveRef.current = null;
      setSavedProfileKey(profileKey);
      savedProfileKeyRef.current = profileKey;
      setProfileState("in");
      setLoggedIn(true);
      setPasswordDraft("");
      setConfirmPasswordDraft("");
      setShowPassword(false);
      setRemoveProfileToken("");
      setProfileRefreshFailed(false);
      applyMyVerified(verified);
      // ID desta conta (trocar de conta troca o ID mostrado;
      // sem ID na resposta, a tela Amigos busca no servidor)
      setMyPlayerId(stats?.playerId ?? null);
      setFriendsData(null);
      setFriendSearch(null);
      setFriendIdDraft("");
      // nível/histórico são DESTA conta: adota os números que o
      // servidor devolveu pra ela (sem número, zera — o sync em
      // seguida confirma), com a trava de snapshot velho
      // acima. Nunca sobra XP da conta anterior neste celular
      // mostrando Nv. alto em conta nova.
      applyProfileXp(adoptedStats?.xp ?? 0, true);
      applyOnlineRecord(
        adoptedStats?.wins ?? 0,
        adoptedStats?.losses ?? 0,
        adoptedStats?.country,
        true,
      );
      saveProgressCache(name, {
        points: total,
        xp: Math.max(0, Math.floor(adoptedStats?.xp ?? 0)),
        wins: Math.max(0, Math.floor(adoptedStats?.wins ?? 0)),
        losses: Math.max(0, Math.floor(adoptedStats?.losses ?? 0)),
        verified,
      });
      setPlayerName(name);
      setNameDraft(name);
      pointsRef.current = total;
      setPoints(total);
      savedGame.savedProfileKey = profileKey;
      savedGame.playerName = name;
      savedGame.points = total;
      rememberSavedProfile(name, profileKey);
      setSavedProfiles(loadSavedProfiles());
      // ajustes do perfil voltam e cada mudança passa a salvar
      // nele; o HUD da cópia desto perfil neste aparelho já vale
      // na hora (attach aplica antes de buscar no servidor) e
      // os ajustes do servidor confirmam logo em seguida
      const attaching = attachProfileSettings(profileKey, name);
      applyProfileSettings();
      void attaching.then(() => {
        if (savedProfileKeyRef.current === profileKey) {
          applyProfileSettings();
        }
      });
      void syncProfile(name, total);
      // total adotado (com a trava de snapshot velho) sobe pro
      // perfil também: servidor com cópia antiga volta a ter
      // o progresso certo, um ganho por vez nas travas dele
      saveProfilePoints(total);
      // entrou no perfil pela trava da Ranqueada BR: vai direto
      // pra ela — e se o toque foi em COMEÇAR, já começa a
      // busca sem precisar tocar de novo
      const intent = rankedIntentRef.current;
      rankedIntentRef.current = null;
      if (intent) {
        setMenuView("online");
        if (intent === "play") {
          window.setTimeout(() => rankedPlayRef.current?.(), 0);
        }
      }
    },
    [
      syncProfile,
      saveProfilePoints,
      applyMyVerified,
      applyProfileSettings,
      applyProfileXp,
      applyOnlineRecord,
    ],
  );

  // progresso provado desta conta neste aparelho, atualizado
  // a cada mudança enquanto ela tá aberta: é a trava que
  // impede snapshot velho do servidor de rebaixar a patente
  // ao reentrar (saveProgressCache nunca grava cópia velha
  // por cima, e um cache por nome não vaza pra outra conta)
  useEffect(() => {
    if (!loggedIn || !playerName) return;
    saveProgressCache(playerName, {
      points,
      xp: profileXp,
      wins: onlineWins,
      losses: onlineLosses,
      verified: myVerified,
    });
  }, [loggedIn, playerName, points, profileXp, onlineWins, onlineLosses, myVerified]);

  // perfil salvo neste aparelho: busca nome, pontos e se já
  // tem senha. Com senha definida, abre o menu direto pela
  // sessão salva; perfil antigo ainda sem senha cai em
  // Criar Conta com o mesmo nome pra definir a senha (a
  // sessão salva aqui prova a posse), sem resetar nada. Sem
  // perfil salvo aqui, a tela de Entrar já tá aberta.
  const profileRefreshDoneRef = useRef(false);
  useEffect(() => {
    if (profileRefreshDoneRef.current) return;
    profileRefreshDoneRef.current = true;
    const profileKey = savedProfileKeyRef.current;
    // se uma partida ranqueada resolver (vitória, derrota ou
    // abandono) enquanto o perfil ainda tá carregando, o total
    // local novo é o vigente: adotar o total que o servidor
    // mandou desfaria a perda/ganho. Nesse caso adota
    // nome/chave do perfil, mantém o total local e salva ele.
    const pointsSeqAtStart = pointsSeqRef.current;
    const totalToAdopt = (serverTotal: number) =>
      pointsSeqRef.current !== pointsSeqAtStart
        ? (pointsRef.current ?? serverTotal)
        : serverTotal;
    let entered = false;
    void (async () => {
      try {
        const res = profileKey
          ? await callProfileActionWithLoadingRetry(() =>
              api.refreshProfile({ profileKey }),
            )
          : null;
        if (res?.ok && res.profileKey && res.hasPassword) {
          entered = true;
          adoptProfile(
            res.name,
            totalToAdopt(res.points),
            res.profileKey,
            res.verified,
            {
              xp: res.xp,
              wins: res.wins,
              losses: res.losses,
              country: res.country,
              playerId: res.playerId,
            },
            true,
          );
        } else if (res?.ok && res.profileKey) {
          // perfil antigo ainda sem senha: cai no Entrar com o
          // nome dele — a senha digitada vira a senha da conta
          // e entra direto, sem Criar Conta nem repetir. A
          // sessão salva continua aqui provando a posse, e
          // pontos/patente/HUD ficam intactos.
          setAuthMode("login");
          setNameDraft(res.name);
          setSavedProfiles(loadSavedProfiles());
          setProfileState("profiles");
          setProfileMsg(
            `Teu perfil ${res.name} já existe e continua com teus pontos e teu HUD. Digita tua senha aqui no Entrar pra continuar jogando!`,
          );
        } else if (profileKey) {
          // o perfil salvo não conferiu (sessão vencida, ou o
          // nome verificado do dono pelo link público): volta
          // pra tela de Entrar SEM apagar o perfil salvo neste
          // aparelho — nada de pontos/HUD se perde, e entrar
          // com nome e senha tenta de novo
          detachProfileSettings();
          setSavedProfileKey("");
          savedProfileKeyRef.current = "";
          setAuthMode("login");
          setProfileState("profiles");
          setSavedProfiles(loadSavedProfiles());
          setProfileRefreshFailed(true);
          applyMyVerified(false);
          savedGame.savedProfileKey = null;
          saveProfileKey(null);
          setProfileError(
            res?.error ??
              "O perfil salvo neste celular não conferiu no servidor. Entra com teu nome e senha, ou cria tua conta — nada foi apagado.",
          );
        }
      } catch {
        // Rush Strike Offline: sem internet pra conferir o
        // perfil salvo, ele abre local neste aparelho com o
        // progresso guardado aqui — BOT, X1 LOCAL e Ranqueada
        // contra a IA jogam sem conexão, e o resultado
        // sincroniza pro Top Regional quando a internet
        // voltar. Sem perfil salvo aqui, vale a tela de
        // Entrar de sempre.
        if (profileKey) {
          const saved = loadSavedProfiles().find(
            (p) => p.profileKey === profileKey,
          );
          const offlineName = saved?.name ?? loadSavedPlayerName() ?? "";
          const cache = offlineName ? loadProgressCache(offlineName) : null;
          if (offlineName && cache) {
            entered = true;
            adoptProfile(
              offlineName,
              totalToAdopt(cache.points),
              profileKey,
              cache.verified === true,
              {
                xp: cache.xp,
                wins: cache.wins,
                losses: cache.losses,
              },
              true,
            );
          } else {
            setAuthMode("login");
            setProfileState("profiles");
            setSavedProfiles(loadSavedProfiles());
            setProfileRefreshFailed(true);
            setProfileError(
              "Sem conexão pra conferir teu perfil salvo neste celular. Confere a internet e tenta entrar de novo!",
            );
          }
        }
      } finally {
        profileReadyRef.current = true;
        // perfil carregado: agora a perda por abandono (fechou o
        // jogo no meio da ranqueada) pode descontar do total certo.
        // Se já entrou numa partida, desconta ao voltar pro menu
        if (screenRef.current === "menu") applyOwedForfeit();
        // partida que resolveu durante o carregamento: o total
        // local vigente salva no perfil agora (o salvamento dela
        // tinha ficado enfileirado esperando entrar na conta)
        if (entered && pointsSeqRef.current !== pointsSeqAtStart) {
          saveProfilePoints(pointsRef.current ?? START_POINTS);
        } else if (entered) {
          flushPendingProfileSave();
        }
      }
    })();
  }, [
    adoptProfile,
    applyMyVerified,
    applyOwedForfeit,
    saveProfilePoints,
    flushPendingProfileSave,
  ]);

  // trocar entre Entrar e Criar Conta: limpa a senha digitada
  // e os avisos, mantém o nome pra não digitar tudo de novo
  const switchAuthMode = (mode: "login" | "register") => {
    if (profileBusy || mode === authMode) return;
    unlockAudio();
    setAuthMode(mode);
    setPasswordDraft("");
    setConfirmPasswordDraft("");
    setShowPassword(false);
    setProfileError("");
    setProfileMsg("");
  };

  // Entrar/Criar Conta com nome de usuário e senha (sem
  // e-mail), como na v177: Entrar abre o perfil com a senha
  // certa — e, se a senha/linha da conta sumiu mas o perfil
  // exato tá salvo neste aparelho, define a senha digitada
  // uma vez e entra direto (v217), sem repetir a senha.
  // Criar Conta cria conta nova já com senha. Erro diz se o
  // problema é o nome (usuário não encontrado) ou a senha
  // (senha errada). ENTRAR nunca troca sozinho pra CRIAR
  // CONTA nem renomeia o nome digitado/salvo (v217: era o
  // bug do print, danielserra virando danielserra1234);
  // sugestão de nome livre só aparece em Criar Conta manual
  // pra nome que não é o perfil salvo neste celular.
  const submitAuth = async () => {
    const name = cleanTypedName(nameDraft);
    if (name.length < 2) {
      setProfileError(
        "Escolhe um nome de usuário com pelo menos 2 letras pra jogar.",
      );
      return;
    }
    if (name.length > 16) {
      setProfileError("O nome de usuário pode ter no máximo 16 letras. Encurta ele um pouquinho e tenta de novo!");
      return;
    }
    if (passwordDraft.length < 4) {
      setProfileError(
        authMode === "login"
          ? "Digita tua senha pra entrar — ela tem pelo menos 4 letras ou números."
          : "Cria uma senha com pelo menos 4 letras ou números.",
      );
      return;
    }
    if (passwordDraft.length > 64) {
      setProfileError("A senha pode ter no máximo 64 letras ou números. Encurta ela um pouquinho e tenta de novo!");
      return;
    }
    if (authMode === "register" && confirmPasswordDraft !== passwordDraft) {
      setProfileError(
        "As senhas não batem: a confirmação tá diferente da senha. Confere as duas e tenta de novo!",
      );
      return;
    }
    // perfil salvo neste celular com esse nome: a sessão salva
    // dele é a prova de posse pra entrar direto (conta sem
    // senha conferível define a digitada) ou definir/trocar a
    // senha dele, sem perder pontos nem HUD. Só a chave DESTE
    // nome vai pro servidor: chave de outra conta aberta aqui
    // nunca prova posse de conta alheia.
    const savedHere = loadSavedProfiles().find(
      (profile) =>
        profile.name.trim().toLowerCase() === name.toLowerCase(),
    );
    const sameAsCurrent =
      !!savedHere ||
      name.toLowerCase() === playerName.trim().toLowerCase();
    // tocou pra entrar/criar: a música do menu já começa neste toque
    if (musicOn) startMenuMusicFromTap();
    unlockAudio();
    setProfileBusy(true);
    setProfileError("");
    setProfileMsg("");
    try {
      const res = await callProfileActionWithLoadingRetry(() =>
        api.enterProfile({
          mode: authMode,
          name,
          password: passwordDraft,
          // conta nova de outra pessoa neste celular nasce dos
          // 1.000 iniciais, nunca dos pontos do perfil anterior
          points: sameAsCurrent
            ? (pointsRef.current ?? START_POINTS)
            : START_POINTS,
          token: tokenRef.current,
          profileKey: savedHere?.profileKey,
        }),
      );
      if (!res.ok || !res.profileKey) {
        // v217: ENTRAR nunca troca sozinho pra CRIAR CONTA e
        // nunca renomeia o nome — perfil salvo neste celular
        // (ex.: danielserra) jamais vira nome sugerido
        // (danielserra1234). Sugestão de nome livre só vale em
        // Criar Conta manual, pra nome que não é o salvo aqui
        // (trava anti-imitação pra outra pessoa).
        if (res.suggestedName && authMode === "register" && !savedHere) {
          setNameDraft(res.suggestedName);
        }
        if (authMode === "login") {
          // fica no Entrar, com o nome intacto. Senha errada
          // limpa o campo pra digitar de novo; usuário não
          // encontrado/sem senha mantém a senha digitada pra
          // corrigir o nome ou tentar de novo sem repetir
          setConfirmPasswordDraft("");
          if (res.errorCode === "wrong_password") {
            setPasswordDraft("");
          }
          setProfileError(
            res.errorCode === "user_not_found"
              ? savedHere
                ? `${res.error ?? "Usuário não encontrado."} Teu perfil ${savedHere.name} continua salvo neste celular — confere o nome e a senha e toca ENTRAR de novo.`
                : (res.error ??
                  "Usuário não encontrado. Confere o nome ou toca em Criar Conta pra criar a tua!")
              : (res.error ?? "Não consegui entrar agora. Tenta de novo!"),
          );
          return;
        }
        // servidor carregando as contas: mantém nome e senha
        // digitados pra tocar de novo sem repetir nada
        if (res.errorCode !== "server_loading") {
          setPasswordDraft("");
          setConfirmPasswordDraft("");
        }
        if (res.errorCode === "password_exists") {
          // nome que já tem conta com senha: Criar Conta manda
          // pro Entrar com o mesmo nome (nunca o contrário)
          setAuthMode("login");
        }
        setProfileError(
          res.error ?? "Não consegui criar tua conta agora. Tenta de novo!",
        );
        return;
      }
      // trocando de conta neste celular: manda qualquer ajuste
      // do perfil anterior ainda esperando salvamento e para de
      // salvar nele antes de abrir o novo — o HUD dele fica
      // guardado, sem apagar nada
      await flushProfileSettings();
      detachProfileSettings(savedProfileKeyRef.current || undefined);
      // conta nova: o servidor valida os pontos (sem salto
      // inventado) e, sendo o mesmo jogador deste aparelho, o
      // total local maior fica, subindo um ganho por vez nos
      // próximos syncs. Perfil que já existia entrando aqui:
      // vale o total guardado no servidor, sem resetar nada —
      // menos se ele for snapshot velho atrás em tudo do
      // progresso provado neste aparelho (trava do adoptProfile).
      adoptProfile(
        res.name,
        res.created && sameAsCurrent
          ? Math.max(res.points, pointsRef.current ?? START_POINTS)
          : res.points,
        res.profileKey,
        res.verified,
        {
          xp: res.xp,
          wins: res.wins,
          losses: res.losses,
          country: res.country,
          playerId: res.playerId,
        },
        !res.created,
      );
      if (musicOn) startMenuMusicFromTap();
      // aviso curto e dispensável sobre o menu (não empurra o
      // JOGAR pra fora da tela)
      setProfileMsg(
        res.created
          ? `Conta criada, ${res.name}! Guarda tua senha — é ela que abre teu perfil em outro celular. ✖`
          : res.passwordDefined
            ? `Senha definida, ${res.name}! Agora é só entrar com esse nome e senha em qualquer celular. Teus pontos e teu HUD continuaram. ✖`
            : `Bem-vindo de volta, ${res.name}! Teu perfil continua de onde estava. ✖`,
      );
    } catch (err) {
      setProfileError(profileActionErrorMessage(err));
    } finally {
      setProfileBusy(false);
    }
  };

  // tocar num perfil salvo neste celular: preenche o nome e
  // abre a aba certa — Entrar pedindo a senha, ou Criar
  // Conta pra definir a senha se o perfil antigo ainda não
  // tem uma. Tocar não abre o perfil sozinho: quem abre é a
  // senha (o perfil que já tá jogando agora volta direto).
  const pickSavedProfile = async (profile: SavedProfile) => {
    if (profileBusy) return;
    unlockAudio();
    setProfileError("");
    setProfileMsg("");
    setRemoveProfileToken("");
    setPasswordDraft("");
    setConfirmPasswordDraft("");
    if (profile.name) setNameDraft(profile.name);
    if (loggedIn && profile.profileKey === savedProfileKeyRef.current) {
      setProfileState("in");
      return;
    }
    setProfileBusy(true);
    try {
      const res = await callProfileActionWithLoadingRetry(() =>
        api.refreshProfile({ profileKey: profile.profileKey }),
      );
      if (!res.ok || !res.profileKey) {
        // servidor ainda carregando as contas guardadas
        // (deploy novo): perfil salvo continua salvo aqui,
        // sem mandar pro Entrar à toa — espera e toca de novo
        if (res.errorCode === "server_loading") {
          setProfileError(
            res.error ??
              "O servidor ainda tá carregando as contas guardadas. Espera alguns segundos e toca de novo — teu perfil não foi apagado.",
          );
          return;
        }
        // perfil salvo aqui que o servidor não conhece (banco
        // novo/resetado): vai direto pro Entrar com o mesmo
        // nome — a conta volta com a senha digitada, sem
        // repetir ela em Criar Conta, sem perder nada
        setAuthMode("login");
        setProfileError(
          `Esse perfil salvo neste celular não conferiu no servidor. Já deixei na aba Entrar com o nome ${profile.name || "dele"}: digita tua senha e toca ENTRAR pra tua conta voltar — nada foi apagado.`,
        );
        return;
      }
      setNameDraft(res.name);
      if (res.hasPassword) {
        setAuthMode("login");
        setProfileMsg(`Digita tua senha pra entrar como ${res.name}.`);
      } else {
        setAuthMode("login");
        setProfileMsg(
          `Teu perfil ${res.name} ainda não tem senha. Digita tua senha aqui no Entrar — ela vira a senha da conta e tu entra direto, com teus pontos e teu HUD.`,
        );
      }
    } catch (err) {
      setProfileError(profileActionErrorMessage(err));
    } finally {
      setProfileBusy(false);
    }
  };

  // Trocar de conta: abre a tela de Entrar/Criar Conta sem
  // encerrar nem apagar a conta atual — ela continua salva
  // aqui, com HUD e tudo, e o botão "Voltar pro menu"
  // retorna pra ela. Os campos vêm vazios pra outra pessoa
  // entrar ou criar a conta dela neste mesmo aparelho.
  const switchProfiles = () => {
    unlockAudio();
    setAuthMode("login");
    setProfileError("");
    setProfileMsg("");
    setPasswordDraft("");
    setConfirmPasswordDraft("");
    setShowPassword(false);
    setRemoveProfileToken("");
    setSavedProfiles(loadSavedProfiles());
    setNameDraft("");
    setMenuView("home");
    setProfileState("profiles");
  };

  // remover UM perfil deste celular (dois toques pra confirmar):
  // só a chave do perfil dele sai daqui e do servidor; os outros perfis
  // e os HUDs salvos de cada um continuam intactos
  const removeSavedProfile = (profile: SavedProfile) => {
    unlockAudio();
    if (removeProfileToken !== profile.profileKey) {
      setRemoveProfileToken(profile.profileKey);
      setProfileMsg(
        `Toca de novo no ✖ pra remover ${profile.name || "esse perfil"} deste celular. A conta continua no servidor — é só entrar de novo com nome e senha.`,
      );
      return;
    }
    setRemoveProfileToken("");
    forgetSavedProfile(profile.profileKey);
    setSavedProfiles(loadSavedProfiles());
    void api
      .forgetProfile({ profileKey: profile.profileKey })
      .catch(() => {});
    if (savedProfileKeyRef.current === profile.profileKey) {
      detachProfileSettings(profile.profileKey);
      setSavedProfileKey("");
      savedProfileKeyRef.current = "";
      setLoggedIn(false);
      applyMyVerified(false);
      savedGame.savedProfileKey = null;
      saveProfileKey(null);
      savePlayerName("");
    }
    setProfileError("");
    setProfileMsg(
      `Perfil ${profile.name || ""} removido deste celular. Os outros perfis e HUDs continuam salvos aqui.`,
    );
  };

  // ---------- ações do menu ----------
  const createRoom = async () => {
    unlockAudio();
    goFullscreen();
    setBusy(true);
    setError("");
    try {
      const res = await api.createRoom({
        token: tokenRef.current,
        weapon,
        name: playerNameRef.current,
        // prova o selo de verificado pro rival ver na partida
        ...profileProof(),
        arena,
      });
      applyMyVerified(res.verified);
      if (res.ok && res.code) {
        // sala por código é amistosa, mas começar ela com ranqueada
        // pendente de outra chave do perfil abandona a ranqueada: perde a derrota
        abandonPendingRanked();
        enterOnline({ code: res.code, slot: 0, arena: res.arena });
      } else {
        setError(res.error ?? "Não consegui criar a sala. Tenta de novo!");
      }
    } catch {
      setError("Sem conexão com o servidor. Confere a internet e tenta de novo!");
    } finally {
      setBusy(false);
    }
  };

  const leaveRoom = async () => {
    const info = roomRef.current;
    if (info?.matched) {
      // sair da ranqueada em andamento perde os pontos de derrota
      // da patente, descontado no servidor. Placar já fechado
      // perfil o resultado de verdade; rival que saiu primeiro ou
      // sala ainda esperando não desconta nada de quem ficou
      const decided = scores.me >= WIN_SCORE || scores.opp >= WIN_SCORE;
      if (oppLeft || phase === "waiting" || phase === "countdown") {
        // busca/entrada/contagem e rival que saiu primeiro não
        // contam derrota pra quem ficou
        cancelRankedMatch();
      } else if (decided || phase === "matchEnd" || showEnd) {
        awardPoints(scores.me >= WIN_SCORE);
      } else {
        forfeitCurrentRanked();
      }
    }
    if (info) {
      try {
        await api.leaveRoom({ code: info.code, slot: info.slot, token: tokenRef.current });
      } catch {
        /* saiu do mesmo jeito */
      }
      try {
        savedGame.room = null;
      } catch {
        /* ok */
      }
      setSavedRoom(null);
    }
    backToMenu();
  };

  const startBot = (fallbackPoints?: number) => {
    unlockAudio();
    goFullscreen();
    // começar contra o Bot com ranqueada pendente de outra chave do perfil
    // abandona ela (perde a derrota); a queda da busca marca a
    // pendência nova logo abaixo
    abandonPendingRanked();
    const canvas = canvasRef.current;
    if (!canvas) return;
    destroyGame();
    botRankedRef.current = fallbackPoints !== undefined;
    setBotRanked(fallbackPoints !== undefined);
    setEmojiOpen(false);
    setBotEnd(null);
    pointsAwardedRef.current = false;
    forfeitedRef.current = false;
    setPointsResult(null);
    // ranqueada contra o Bot: registra no servidor antes de
    // começar (sem travar a entrada se a rede falhar), pra sair
    // ou fechar o jogo de qualquer jeito no meio descontar a
    // derrota. Durante a partida é 100% local: nenhum sync,
    // nenhum sinal de vida, nenhuma medição de ping — ping
    // 0ms e zero atraso de rede. Os pontos fecham no fim.
    // Treino não registra nada.
    if (fallbackPoints !== undefined) {
      registerRankedMatch({ kind: "bot", matchId: newRankedMatchId() });
    } else {
      rankedMatchRef.current = null;
      rankedActiveRef.current = false;
    }
    const botName = randomBotName();
    // o Bot entra com uma skin de animal sorteada (sem a
    // Dourada, que é prêmio do Mestre)
    const botSkin = BOT_LOOKS[Math.floor(Math.random() * BOT_LOOKS.length)] ?? "gato-preto";
    const game = new Game(canvas, {
      mode: "bot",
      localSlot: 0,
      myName: playerNameRef.current,
      oppName: botName,
      myVerified: myVerifiedRef.current,
        myReward: rewardForPoints(pointsRef.current ?? START_POINTS),
        myCharacter: resolveLoadout(character, skin, pointsRef.current ?? START_POINTS, onlineWins).character,
        mySkin: resolveLoadout(character, skin, pointsRef.current ?? START_POINTS, onlineWins).skin,
      weapon,
      fpsCap,
      graphics,
      showFps,
      controls: controlsLayout,
      controlsOpacity,
      arena,
      robotWeapon,
      oppCharacter: botSkin,
      oppSkin: "padrao",
      difficulty:
        fallbackPoints !== undefined
          ? fallbackBotDifficulty(fallbackPoints)
          : difficulty,
      // busca online que caiu contra o Bot: emojis na partida
      // igual contra jogador real (o Bot responde também)
      rankedBot: fallbackPoints !== undefined,
      // sem enfraquecimento escondido: o nível já diz tudo (no
      // fácil ele anda mal, mas o dano do tiro é cheio)
      robotSkill: 1,
      onBotMatchEnd: (won, me, opp) => {
        // treino não mexe em pontos/patente; só a queda da busca
        // online contra o Bot conta rank
        const ranked = botRankedRef.current;
        if (ranked) awardPoints(won);
        window.setTimeout(
          () => setBotEnd({ won, me, opp, ranked, name: botName }),
          1500,
        );
      },
    });
    gameRef.current = game;
    game.start();
    game.startBotMatch();
    setScreen("bot");
  };

  // sair da partida contra o Bot: se ela veio da busca online
  // (ranqueada) e ainda não acabou, perde os pontos de derrota da
  // patente. Treino sai sem perder nada
  const leaveBot = () => {
    if (botRankedRef.current && !botEnd) {
      // ainda na contagem a partida nem começou: cancela sem
      // contar derrota; jogando de verdade, sair é abandono
      if (Date.now() - rankedStartedAtRef.current < 3400) {
        cancelRankedMatch();
      } else {
        forfeitCurrentRanked();
      }
    }
    backToMenu();
  };

  // Modo Duo: 2x2 contra bots — tu e um parceiro bot (azul)
  // contra dois bots vermelhos. Amistoso: não conta pontos nem
  // patente. A rodada só acaba quando um duo inteiro cai.
  const startDuo = () => {
    unlockAudio();
    goFullscreen();
    abandonPendingRanked();
    const canvas = canvasRef.current;
    if (!canvas) return;
    destroyGame();
    botRankedRef.current = false;
    setBotRanked(false);
    setBotEnd(null);
    pointsAwardedRef.current = false;
    forfeitedRef.current = false;
    setPointsResult(null);
    rankedMatchRef.current = null;
    rankedActiveRef.current = false;
    const names = new Set<string>();
    while (names.size < 3) names.add(randomBotName());
    const [allyName, foe1Name, foe2Name] = [...names] as [string, string, string];
    const duoChars: CharacterId[] = [
      "soldado-verde",
      "gato-preto",
      "gata-branca",
      "panda",
      "raposa",
      "robo",
    ];
    const pickChar = () =>
      duoChars[Math.floor(Math.random() * duoChars.length)] ?? "gato-preto";
    const allWeapons: WeaponId[] = ["fuzil", "escopeta", "p40", "mp5", "p90", "thompson"];
    const foe2Weapon =
      allWeapons[(allWeapons.indexOf(robotWeapon) + 2) % allWeapons.length] ?? "mp5";
    const game = new Game(canvas, {
      mode: "duo",
      localSlot: 0,
      myName: playerNameRef.current,
      myVerified: myVerifiedRef.current,
      myReward: rewardForPoints(pointsRef.current ?? START_POINTS),
      myCharacter: resolveLoadout(character, skin, pointsRef.current ?? START_POINTS, onlineWins).character,
      mySkin: resolveLoadout(character, skin, pointsRef.current ?? START_POINTS, onlineWins).skin,
      weapon,
      fpsCap,
      graphics,
      showFps,
      controls: controlsLayout,
      controlsOpacity,
      arena,
      robotWeapon,
      difficulty,
      robotSkill: 1,
      duoNames: [allyName, foe1Name, foe2Name],
      duoWeapons: [robotWeapon, robotWeapon, foe2Weapon],
      duoCharacters: [pickChar(), pickChar(), pickChar()],
      duoSkins: ["padrao", "padrao", "padrao"],
      onBotMatchEnd: (won, me, opp) => {
        window.setTimeout(
          () => setBotEnd({ won, me, opp, ranked: false, name: "duo rival", duo: true }),
          1500,
        );
      },
    });
    gameRef.current = game;
    game.start();
    game.startLocalMatch();
    setScreen("bot");
  };

  // ---------- Ranqueada offline contra a IA ----------
  // COMEÇAR abre a contagem de 10 segundos ("Entrando na
  // partida…" + número grande 10→1 + CANCELAR) e entra contra
  // a IA no nível da patente (nome brasileiro, sem "BOT" no
  // nome). Nunca procura jogador real neste jogo. Cancelar na
  // contagem não perde pontos: nada foi registrado ainda. O
  // resultado sincroniza pro Top Regional quando tiver
  // internet (pendência salva no aparelho + retry no menu e
  // quando a conexão volta).
  //
  // O prazo NÃO depende de um relógio só: é conferido por
  // quadros, intervalo e timer, nos dois relógios do aparelho
  // (performance.now e Date.now) — relógio congelado já travou
  // espera no celular, com o contador parado e sem entrar em
  // partida nenhuma.
  const fallBackToBot = (id: number) => {
    if (searchIdRef.current !== id) return;
    searchIdRef.current += 1;
    setSearching(false);
    startBot(pointsRef.current ?? START_POINTS);
  };
  searchFallbackRef.current = () => {
    if (searching) fallBackToBot(searchIdRef.current);
  };

  const startRankedOffline = () => {
    unlockAudio();
    // Ranqueada só com perfil aberto: sem perfil, aparece a
    // tela de Entrar/Criar Conta e a contagem nem começa
    if (!requireProfileForRanked("play")) return;
    // resultado da ranqueada anterior ainda registrando no
    // servidor: espera ele fechar pra não misturar as partidas
    if (rankedRetryRef.current || owedPendingRef.current) {
      applyOwedForfeit();
      const retry = rankedRetryRef.current;
      if (retry) {
        void settleRankedOnServer(retry.action, retry.pending, retry.outcome);
      }
      setError("Espera um pouquinho: o resultado da última ranqueada ainda tá sincronizando. Com internet ele fecha sozinho e tu já joga a próxima!");
      return;
    }
    if (searching) return;
    setError("");
    searchIdRef.current += 1;
    searchStartRef.current = performance.now();
    searchStartDateRef.current = Date.now();
    setSearchSecs(0);
    setSearching(true);
  };
  // quem entrou na conta pela trava da ranqueada já cai direto
  // na contagem
  rankedPlayRef.current = () => startRankedOffline();

  // contador da busca + prazo pra cair contra o Bot, conferido por
  // vários relógios ao mesmo tempo (quadros, intervalo e timer do
  // prazo, nos dois relógios do aparelho): um relógio só já ficou
  // congelado no celular com o contador parado e a busca nunca
  // entrava em partida. Voltou de segundo plano com o prazo
  // vencido? Cai contra o Bot na hora, sem esperar o servidor.
  useEffect(() => {
    if (!searching) return;
    let raf = 0;
    let lastSecs = -1;
    const checkDeadline = () => {
      if (searchStartRef.current <= 0) return false;
      const elapsed = Math.max(
        performance.now() - searchStartRef.current,
        Date.now() - searchStartDateRef.current,
      );
      const secs = Math.min(RANKED_SEARCH_MS / 1000, Math.floor(elapsed / 1000));
      if (secs !== lastSecs) {
        lastSecs = secs;
        setSearchSecs(secs);
      }
      if (elapsed >= RANKED_SEARCH_MS) {
        searchFallbackRef.current();
        return true;
      }
      return false;
    };
    const frame = () => {
      if (!checkDeadline()) raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    const interval = window.setInterval(checkDeadline, 250);
    const remaining = Math.max(
      0,
      RANKED_SEARCH_MS -
        Math.max(
          performance.now() - searchStartRef.current,
          Date.now() - searchStartDateRef.current,
        ),
    );
    const deadlineTimer = window.setTimeout(checkDeadline, remaining + 50);
    const onWake = () => {
      if (!document.hidden) checkDeadline();
    };
    document.addEventListener("visibilitychange", onWake);
    window.addEventListener("focus", onWake);
    window.addEventListener("pageshow", onWake);
    return () => {
      cancelAnimationFrame(raf);
      window.clearInterval(interval);
      window.clearTimeout(deadlineTimer);
      document.removeEventListener("visibilitychange", onWake);
      window.removeEventListener("focus", onWake);
      window.removeEventListener("pageshow", onWake);
    };
  }, [searching]);

  const cancelMatchmaking = () => {
    unlockAudio();
    searchIdRef.current += 1;
    setSearching(false);
  };

  const pickRedWeapon = (w: WeaponId) => {
    setRedWeapon(w);
    try {
      updateSettings({ redWeapon: w });
    } catch {
      /* ok */
    }
  };

  const startLocal = () => {
    unlockAudio();
    goFullscreen();
    // X1 Local é amistoso, mas começar ele com ranqueada pendente
    // de outra chave do perfil abandona a ranqueada: perde a derrota dela
    abandonPendingRanked();
    const canvas = canvasRef.current;
    if (!canvas) return;
    destroyGame();
    setLocalEnd(null);
    pointsAwardedRef.current = false;
    forfeitedRef.current = false;
    rankedMatchRef.current = null;
    rankedActiveRef.current = false;
    setPointsResult(null);
    const game = new Game(canvas, {
      mode: "local",
      localSlot: 0,
      // azul pelo nome do perfil se houver; vermelho sem nome
      // cadastrado continua "VERMELHO" na barrinha
      myName: playerNameRef.current,
      myVerified: myVerifiedRef.current,
        myReward: rewardForPoints(pointsRef.current ?? START_POINTS),
        myCharacter: resolveLoadout(character, skin, pointsRef.current ?? START_POINTS, onlineWins).character,
        mySkin: resolveLoadout(character, skin, pointsRef.current ?? START_POINTS, onlineWins).skin,
      weapon,
      fpsCap,
      graphics,
      showFps,
      controls: controlsLayout,
      controlsOpacity,
      arena,
      robotWeapon: redWeapon,
      oppCharacter: resolveLoadout(
        redCharacter,
        "padrao",
        pointsRef.current ?? START_POINTS,
        onlineWins,
      ).character,
      onLocalMatchEnd: (winner, me, opp) => {
        // mesmo celular é amistoso: não conta pontos nem patente
        window.setTimeout(() => setLocalEnd({ winner, me, opp }), 1500);
      },
    });
    gameRef.current = game;
    game.start();
    game.startLocalMatch();
    setScreen("local");
  };

  const localRematch = () => {
    unlockAudio();
    goFullscreen();
    setLocalEnd(null);
    pointsAwardedRef.current = false;
    setPointsResult(null);
    gameRef.current?.startLocalMatch();
  };

  // REVANCHE da tela final: sempre uma partida NOVA do mesmo
  // modo, placar zerado e sem reaplicar os pontos da anterior
  // (o desfecho dela já fechou uma vez só no servidor).
  // Ranqueada não tem revanche direta contra o mesmo rival:
  // sai da sala encerrada e inicia uma nova busca. Sala por
  // código cria uma sala nova pra mandar o código de novo.
  const rematchOnline = async () => {
    unlockAudio();
    const wasRanked = !!roomRef.current?.matched;
    await leaveRoom();
    setHomeMode("online");
    setMenuView("online");
    if (wasRanked) {
      startRankedOffline();
    } else {
      await createRoom();
    }
  };
  const rematchBot = () => {
    unlockAudio();
    if (botEnd?.duo) {
      startDuo();
    } else if (botEnd?.ranked) {
      // caiu contra a IA na busca: revanche é nova busca
      // ranqueada, nunca treino disfarçado
      backToMenu();
      setHomeMode("online");
      setMenuView("online");
      startRankedOffline();
    } else {
      startBot();
    }
  };

  const copyCode = async () => {
    if (!room) return;
    const code = room.code;
    let ok = false;
    // método moderno; dentro do app ele costuma ser bloqueado...
    try {
      await navigator.clipboard.writeText(code);
      ok = true;
    } catch {
      /* tenta o método antigo abaixo */
    }
    // ...então cai pro método antigo (textarea invisível + execCommand),
    // que funciona onde a API moderna é negada
    if (!ok) {
      try {
        const ta = document.createElement("textarea");
        ta.value = code;
        ta.setAttribute("readonly", "");
        ta.style.position = "fixed";
        ta.style.top = "0";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        ta.setSelectionRange(0, code.length);
        ok = document.execCommand("copy");
        document.body.removeChild(ta);
      } catch {
        ok = false;
      }
    }
    setCopied(ok);
    setCopyFailed(!ok);
    if (ok) window.setTimeout(() => setCopied(false), 2000);
  };

  // opção das armas: Fuzil AK e Escopeta de sempre + P40, MP5,
  // P90 e Thompson, cada uma com seu estilo de tiro
  // só o nome de cada arma, sem ícone nem descrição (pedido do dono)
  const WEAPON_OPTIONS: { id: WeaponId; label: string }[] = [
    { id: "fuzil", label: "Fuzil AK" },
    { id: "escopeta", label: "Escopeta" },
    { id: "p40", label: "P40" },
    { id: "mp5", label: "MP5" },
    { id: "p90", label: "P90" },
    { id: "thompson", label: "Thompson" },
  ];
  const weaponSeg = (
    value: WeaponId,
    onPick: (w: WeaponId) => void,
    label: string,
    // grade da Ranqueada BR, do Contra Bot e do X1 Local:
    // silhueta limpa + check na ativa; nos outros modos
    // continua só o nome
    withSilhouette = false,
  ) => (
    <div
      className={`seg weapons${withSilhouette ? " weapons-ranked" : ""}`}
      role="group"
      aria-label={label}
    >
      {WEAPON_OPTIONS.map((w) => (
        <button
          key={w.id}
          type="button"
          className={value === w.id ? "on" : ""}
          aria-pressed={value === w.id}
          aria-label={`${label}: ${w.label}${value === w.id ? ", selecionada" : ""}`}
          onClick={() => {
            unlockAudio();
            onPick(w.id);
          }}
        >
          {withSilhouette && <WeaponSilhouette id={w.id} />}
          <b>{w.label}</b>
          {withSilhouette && value === w.id && (
            <span className="weapon-check" aria-hidden="true">
              <LobbyIcon name="check" />
            </span>
          )}
        </button>
      ))}
    </div>
  );

  // tela de Entrar/Criar Conta, antes do menu, como na v177:
  // nome de usuário e senha, sem e-mail. Perfis salvos neste
  // aparelho aparecem pra tocar e preencher o nome — quem
  // abre o perfil é a senha. Perfil antigo ainda sem senha
  // define a senha no Entrar com o mesmo nome, sem repetir.
  const profilesScreen = (
    <div className="nick-screen">
      <img
        src={menuHero}
        alt=""
        aria-hidden="true"
        className="lobby-bg nick-bg"
      />
      <div className="lobby-shade nick-shade" aria-hidden="true" />
      <div className="nick-content">
        <div className="lobby-title nick-title">
          <h1 className="game-title hero-title">
            <span className="a">RUSH</span> <span className="b">STRIKE</span>
          </h1>
          <p className="lobby-offline-tag">OFFLINE</p>
        </div>

        <form
          className="nick-card"
          aria-label={
            authMode === "login"
              ? "Entrar com nome de usuário e senha"
              : "Criar conta com nome de usuário e senha"
          }
          onSubmit={(e) => {
            e.preventDefault();
            void submitAuth();
          }}
        >
          <h2 className="nick-heading">
            {authMode === "login" ? "Entrar" : "Criar Conta"}
          </h2>

          <div className="auth-tabs" role="group" aria-label="Entrar ou criar conta">
            <button
              type="button"
              className={`auth-tab${authMode === "login" ? " on" : ""}`}
              aria-pressed={authMode === "login"}
              disabled={profileBusy}
              onClick={() => switchAuthMode("login")}
            >
              Entrar
            </button>
            <button
              type="button"
              className={`auth-tab${authMode === "register" ? " on" : ""}`}
              aria-pressed={authMode === "register"}
              disabled={profileBusy}
              onClick={() => switchAuthMode("register")}
            >
              Criar Conta
            </button>
          </div>

          {savedProfiles.length > 0 && (
            <div
              className="nick-list"
              role="group"
              aria-label="Perfis salvos neste celular"
            >
              <span className="nick-saved-label">
                Perfis salvos neste celular
              </span>
              {savedProfiles.map((profile) => (
                <div className="nick-profile-row" key={profile.profileKey}>
                  <button
                    type="button"
                    className="nick-profile"
                    disabled={profileBusy}
                    aria-label={`Entrar com o perfil ${profile.name || "salvo neste celular"}${
                      loggedIn && profile.profileKey === savedProfileKey
                        ? ", jogando agora"
                        : ""
                    }`}
                    onClick={() => void pickSavedProfile(profile)}
                  >
                    <LobbyIcon name="jogador" className="nick-profile-icon" />
                    <span className="nick-profile-name">
                      {profile.name || "Perfil salvo"}
                    </span>
                    <span className="nick-profile-sub">
                      {loggedIn && profile.profileKey === savedProfileKey
                        ? "jogando agora"
                        : "salvo neste celular"}
                    </span>
                  </button>
                  <button
                    type="button"
                    className={`nick-remove${
                      removeProfileToken === profile.profileKey
                        ? " confirm"
                        : ""
                    }`}
                    aria-label={
                      removeProfileToken === profile.profileKey
                        ? `Confirmar remover o perfil ${profile.name || "salvo"} deste celular`
                        : `Remover o perfil ${profile.name || "salvo"} deste celular`
                    }
                    onClick={() => removeSavedProfile(profile)}
                  >
                    ✖
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="nick-field">
            <label className="nick-label" htmlFor="conta-nome">
              Nome de usuário
            </label>
            <div className="nick-input-wrap">
              <LobbyIcon name="jogador" className="nick-input-icon" />
              <input
                {...FIELDS.enterProfile.name}
                id="conta-nome"
                name="username"
                className="nick-input"
                type="text"
                aria-label="Nome de usuário"
                placeholder="Teu nome de usuário"
                autoComplete="username"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                value={nameDraft}
                onChange={(e) => setNameDraft(e.target.value)}
              />
            </div>
          </div>

          <div className="nick-field">
            <label className="nick-label" htmlFor="conta-senha">
              Senha
            </label>
            <div className="nick-input-wrap">
              <LobbyIcon name="chave" className="nick-input-icon" />
              <input
                {...FIELDS.enterProfile.password}
                id="conta-senha"
                name="password"
                className="nick-input nick-password"
                type={showPassword ? "text" : "password"}
                aria-label="Senha"
                placeholder={
                  authMode === "login"
                    ? "Tua senha"
                    : "Cria uma senha (mín. 4)"
                }
                autoComplete={
                  authMode === "login" ? "current-password" : "new-password"
                }
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                value={passwordDraft}
                onChange={(e) => setPasswordDraft(e.target.value)}
              />
              <button
                type="button"
                className="nick-password-toggle"
                aria-label={showPassword ? "Ocultar a senha" : "Mostrar a senha"}
                aria-pressed={showPassword}
                onClick={() => {
                  unlockAudio();
                  setShowPassword((v) => !v);
                }}
              >
                {showPassword ? "Ocultar" : "Mostrar"}
              </button>
            </div>
          </div>

          {authMode === "register" && (
            <div className="nick-field">
              <label className="nick-label" htmlFor="conta-senha-confirma">
                Confirmar senha
              </label>
              <div className="nick-input-wrap">
                <LobbyIcon name="chave" className="nick-input-icon" />
                <input
                  {...FIELDS.enterProfile.password}
                  id="conta-senha-confirma"
                  name="password-confirm"
                  className="nick-input"
                  type={showPassword ? "text" : "password"}
                  aria-label="Confirmar senha"
                  placeholder="Repete a senha"
                  autoComplete="new-password"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  value={confirmPasswordDraft}
                  onChange={(e) => setConfirmPasswordDraft(e.target.value)}
                />
              </div>
            </div>
          )}

          {profileError && (
            <p role="alert" className="nick-error">
              {profileError}
            </p>
          )}
          {profileMsg && (
            <p className="nick-msg" aria-live="polite">
              {profileMsg}
            </p>
          )}

          <button type="submit" className="nick-submit" disabled={profileBusy}>
            {profileBusy
              ? authMode === "login"
                ? "ENTRANDO…"
                : "CRIANDO CONTA…"
              : authMode === "login"
                ? "ENTRAR"
                : "CRIAR CONTA"}
          </button>

          {hasProfile && (
            <button
              type="button"
              className="nick-back"
              onClick={() => {
                unlockAudio();
                setProfileError("");
                setProfileMsg("");
                setPasswordDraft("");
                setConfirmPasswordDraft("");
                setProfileState("in");
              }}
            >
              Voltar pro menu
            </button>
          )}

          <p className="nick-note">
            {authMode === "login"
              ? "Conta só do Rush Strike Offline: nome, senha, patente e pontos separados do jogo online. Teu perfil e HUD continuam guardados aqui."
              : "Sem e-mail: é só nome e senha. Guarda tua senha — é ela que abre teu perfil em outro celular. Perfil que já existe neste celular entra pela aba Entrar com o mesmo nome, sem perder pontos nem HUD."}
          </p>

          <p className="lobby-footer-credit nick-footer">
            Rush Strike Offline · Jogo criado por Daniel Serra · {GAME_VERSION}
          </p>
        </form>
      </div>
    </div>
  );

  // ranqueada em andamento agora (busca online contra jogador real
  // ou contra o Bot da busca): sair perde os pontos de derrota da
  // patente, e a confirmação de sair avisa o valor exato que sai
  // (no piso de 1.000 a perda real é menor, até zero)
  const currentRank = rankOf(points);
  const rankedLossNow = Math.min(
    currentRank.loss,
    Math.max(0, points - START_POINTS),
  );
  const onlineRankedLive =
    screen === "online" &&
    !!room?.matched &&
    (phase === "play" || phase === "roundEnd") &&
    !showEnd &&
    !oppLeft &&
    scores.me < WIN_SCORE &&
    scores.opp < WIN_SCORE;
  const botRankedLive = screen === "bot" && botRanked && !botEnd;
  const rankedLive = onlineRankedLive || botRankedLive;
  // o visual equipado agora — um só: o Rei Dourado (skin
  // Dourada) ou o desenho do personagem (soldado, animal ou
  // Ninja). Visual de patente só vale com os pontos dela;
  // caiu de patente, entra o Soldado Bravo até subir de novo
  // (a escolha continua guardada no perfil)
  const { character: effectiveCharacter, skin: effectiveSkin } =
    resolveLoadout(character, skin, points, onlineWins);
  const equippedVisualId: VisualId =
    effectiveSkin === "dourada"
      ? "dourada"
      : (effectiveCharacter as VisualId);
  const equippedId: CharacterId =
    effectiveSkin === "dourada" ? "dourado" : effectiveCharacter;
  // voltar no meio da partida sai pelo mesmo caminho do botão
  // Sair: na ranqueada perde a derrota e mostra o aviso no menu
  exitMatchRef.current = () => {
    if (screen === "online") void leaveRoom();
    else if (screen === "bot") leaveBot();
    else if (screen === "local") backToMenu();
  };
  const rankedExitWarning = !pauseOpen && confirmExit && rankedLive && (
    <div
      role="alert"
      style={{
        position: "absolute",
        top: "calc(max(8px, env(safe-area-inset-top)) + 44px)",
        left: 8,
        zIndex: 6,
        maxWidth: "min(320px, calc(100vw - 16px))",
        background: "rgba(69,10,10,.92)",
        border: "1.5px solid #f87171",
        color: "#fecaca",
        borderRadius: 14,
        padding: "8px 12px",
        fontWeight: 800,
        fontSize: 13,
        lineHeight: 1.4,
      }}
    >
      ⚠️ Abandonar a ranqueada perde{" "}
      {rankedLossNow > 0 ? `−${fmtPoints(rankedLossNow)} pontos` : "a derrota"} (
      {currentRank.label}), igual a perder a partida. Toca em Sair de novo pra
      confirmar.
    </div>
  );

  // menu da partida (ícone de pausa): Continuar fecha na hora;
  // Sair mantém a confirmação de dois toques e, na Ranqueada,
  // o aviso exato da perda. Online/ranqueada não pausa — o
  // aviso deixa isso claro pra ninguém abrir achando que
  // congelou o rival.
  const pauseIsLive = screen === "online" || (screen === "bot" && botRanked);
  const pauseMenu = pauseOpen &&
    screen !== "menu" &&
    !showEnd &&
    !botEnd &&
    !localEnd &&
    !(screen === "online" && oppLeft) && (
      <div className="pause-overlay">
        <div
          className="pause-panel"
          role="dialog"
          aria-modal="true"
          aria-label={pauseIsLive ? "Menu da partida" : "Partida pausada"}
        >
          <h2 className="pause-title">
            {pauseIsLive ? "MENU DA PARTIDA" : "PAUSA"}
          </h2>
          <p className="pause-note">
            {pauseIsLive
              ? "A partida continua rolando — este menu não pausa o jogo nem o rival."
              : "Partida pausada neste aparelho."}
          </p>
          {confirmExit && rankedLive && (
            <p className="pause-warning" role="alert">
              ⚠️ Abandonar a ranqueada perde{" "}
              {rankedLossNow > 0
                ? `−${fmtPoints(rankedLossNow)} pontos`
                : "a derrota"}{" "}
              ({currentRank.label}), igual a perder a partida. Toca em
              Confirmar saída pra sair mesmo.
            </p>
          )}
          {confirmExit && !rankedLive && (
            <p className="pause-warning" role="alert">
              Sair encerra esta partida. Toca em Confirmar saída pra sair
              mesmo.
            </p>
          )}
          <button
            type="button"
            className="pause-continue"
            onClick={() => {
              unlockAudio();
              setConfirmExit(false);
              setPauseOpen(false);
            }}
          >
            ▶ CONTINUAR
          </button>
          <button
            type="button"
            className={`pause-exit${confirmExit ? " confirm" : ""}`}
            aria-label={
              confirmExit
                ? rankedLive
                  ? `Confirmar sair da ranqueada e perder ${rankedLossNow} pontos`
                  : "Confirmar sair da partida"
                : "Sair da partida"
            }
            onClick={() =>
              exitTap(() => {
                setPauseOpen(false);
                if (screen === "online") void leaveRoom();
                else if (screen === "bot") leaveBot();
                else if (screen === "local") backToMenu();
              })
            }
          >
            {confirmExit
              ? rankedLive && rankedLossNow > 0
                ? `⚠️ CONFIRMAR SAÍDA · −${fmtPoints(rankedLossNow)} Pontos`
                : "⚠️ CONFIRMAR SAÍDA"
              : "SAIR DA PARTIDA"}
          </button>
        </div>
      </div>
    );

  // indicador de ping (pedido do dono): verde até 60ms,
  // amarelo/laranja de 61 a 150ms, vermelho acima — dá pra ver
  // na hora se o lag é da conexão/servidor. Fica pequenininho na
  // faixa do topo, colado na borda esquerda abaixo da pausa/tela
  // cheia e fora do placar: não cobre o FPS no canto do placar,
  // nem soldado, nome ou placar de ninguém.
  // O ícone é SVG na cor do ping (o emoji 📶 tem cor própria
  // laranja no Android e ignorava a cor do texto: Ping 0ms
  // aparecia com ícone laranja)
  const pingColor =
    pingMs === null ? "#c7d2fe" : pingMs <= 60 ? "#4ade80" : pingMs <= 150 ? "#fbbf24" : "#f87171";
  const pingBars = (filled: number) => (
    <svg width="13" height="11" viewBox="0 0 13 11" aria-hidden="true" style={{ flexShrink: 0 }}>
      {[3, 5.5, 8, 10.5].map((h, i) => (
        <rect
          key={h}
          x={i * 3.4}
          y={11 - h}
          width="2.4"
          height={h}
          rx="0.7"
          fill={i < filled ? "currentColor" : "rgba(255,255,255,.22)"}
        />
      ))}
    </svg>
  );
  const pingFilled =
    pingMs === null ? 0 : pingMs <= 60 ? 4 : pingMs <= 100 ? 3 : pingMs <= 150 ? 2 : 1;
  const pingChip = (
    <div
      role="status"
      aria-label={pingMs === null ? "Medindo o ping" : `Ping ${pingMs} milissegundos`}
      style={{
        position: "absolute",
        top: "calc(max(4px, env(safe-area-inset-top)) + 34px)",
        left: 4,
        zIndex: 6,
        background: "rgba(6,9,20,.45)",
        border: "1px solid rgba(165,180,252,.35)",
        color: pingColor,
        borderRadius: 999,
        padding: "0px 6px",
        fontWeight: 800,
        fontSize: 10,
        lineHeight: 1.5,
        pointerEvents: "none",
        display: "inline-flex",
        alignItems: "center",
        gap: 4,
      }}
    >
      {pingBars(pingFilled)}
      {pingMs === null ? "Ping …" : `Ping ${pingMs}ms`}
    </div>
  );

  // contra o Bot (treino, Duo e a queda da busca ranqueada) a
  // partida roda 100% neste aparelho, sem servidor nem rede:
  // o ping é 0ms de verdade, fixo, no mesmo lugar do chip online
  const localPingChip = (
    <div
      role="status"
      aria-label="Ping 0 milissegundos, partida local neste aparelho"
      style={{
        position: "absolute",
        top: "calc(max(4px, env(safe-area-inset-top)) + 34px)",
        left: 4,
        zIndex: 6,
        background: "rgba(6,9,20,.45)",
        border: "1px solid rgba(165,180,252,.35)",
        color: "#4ade80",
        borderRadius: 999,
        padding: "0px 6px",
        fontWeight: 800,
        fontSize: 10,
        lineHeight: 1.5,
        pointerEvents: "none",
        display: "inline-flex",
        alignItems: "center",
        gap: 4,
      }}
    >
      {pingBars(4)}
      Ping 0ms
    </div>
  );

  // emojis pra se comunicar com o adversário na partida online
  // (contra jogador real e também quando a busca ranqueada cai
  // contra o Bot): toca no 😊 e os emojis aparecem; escolheu, a
  // bolhinha aparece em cima do personagem pros dois verem
  const emojiControls = (
    <>
      <button
        type="button"
        className="emoji-btn"
        aria-label="Emojis pra falar com o adversário"
        aria-expanded={emojiOpen}
        onClick={() => {
          unlockAudio();
          setEmojiOpen((v) => !v);
        }}
      >
        😊
      </button>
      {emojiOpen && (
        <div
          className="emoji-picker"
          role="group"
          aria-label="Escolher emoji pra mandar pro adversário"
        >
          {MATCH_EMOJIS.map((emoji) => (
            <button
              key={emoji}
              type="button"
              className="emoji-pick"
              aria-label={`Mandar emoji ${
                emoji === "😡"
                  ? "bravo"
                  : emoji === "😎"
                    ? "de óculos escuros"
                    : emoji === "😭"
                      ? "chorando"
                      : "rindo"
              } pro adversário`}
              onClick={() => {
                unlockAudio();
                gameRef.current?.sendEmoji(emoji);
                setEmojiOpen(false);
              }}
            >
              {emoji}
            </button>
          ))}
        </div>
      )}
    </>
  );

  return (
    <div ref={rootRef} className={expanded ? "game-root expanded" : "game-root"}>
      <canvas ref={canvasRef} className="block" aria-label="Arena do jogo" />
      {pauseMenu}

      {screen === "menu" && (
        <img src={menuWallpaper} alt="" aria-hidden="true" className="menu-wallpaper" />
      )}

      {editingControls && (
        <ControlsEditor
          layout={controlsLayout}
          opacity={controlsOpacity}
          onChange={(next) => {
            setControlsLayout(next);
            saveControlsLayout(next);
          }}
          onOpacityChange={(next) => {
            setControlsOpacity(next);
            saveControlsOpacity(next);
          }}
          onClose={() => {
            unlockAudio();
            setEditingControls(false);
          }}
        />
      )}

      {/* portão do perfil: conferindo o perfil salvo neste
          celular, tela de perfis, e só depois o menu/partida */}
      {screen === "menu" && profileState === "checking" && (
        <div className="nick-screen" role="status" aria-label="Abrindo teu perfil salvo neste celular">
          <img src={menuHero} alt="" aria-hidden="true" className="lobby-bg" />
          <div className="lobby-shade" aria-hidden="true" />
          <div className="nick-content nick-checking">
            <div className="lobby-title nick-title">
              <h1 className="game-title hero-title">
                <span className="a">RUSH</span> <span className="b">STRIKE</span>
              </h1>
              <p className="lobby-offline-tag">OFFLINE</p>
                </div>
            <div className="boot-loading-bar" aria-hidden="true">
              <span />
            </div>
            <p className="nick-checking-text">Abrindo teu perfil…</p>
          </div>
        </div>
      )}
      {screen === "menu" && profileState === "profiles" && profilesScreen}

      {screen === "menu" && profileState === "in" && (
        <div
          className={
            menuView === "home"
              ? "overlay menu-overlay lobby-overlay"
              : `overlay menu-overlay view-${menuView}`
          }
          style={
            menuView === "home"
              ? ({
                  "--lobby-accent": ARENA_THEME[arena].accent,
                  "--lobby-play-a": ARENA_THEME[arena].playA,
                  "--lobby-play-b": ARENA_THEME[arena].playB,
                } as CSSProperties)
              : undefined
          }
        >
          {menuView === "home" && (
            <>
              {/* arte do soldado em tela cheia, sem caixa: o
                  lobby inteiro flutua sobre ela com degradê
                  escuro nas bordas pra leitura */}
              <img
                src={menuHero}
                alt=""
                aria-hidden="true"
                className="lobby-bg lobby-bg-home"
              />
              <div className="lobby-shade" aria-hidden="true" />
              <div className="lobby-tint" aria-hidden="true" />
              <div className="home-menu">
                {(() => {
                  const rank = rankOf(points);
                  const lvl = profileLevel(profileXp);
                  const modes = [
                    {
                      id: "bot" as const,
                      label: "Bot",
                      sub: "Treino",
                      icon: "robo" as LobbyIconName,
                      aria: "Contra Bot, treino sozinho",
                    },
                    {
                      id: "local" as const,
                      label: "X1 Local",
                      sub: "2 jogadores",
                      icon: "dois" as LobbyIconName,
                      aria: "X1 Local, dois jogadores no mesmo dispositivo",
                    },
                    {
                      id: "online" as const,
                      label: "Ranqueada",
                      sub: "Vale rank",
                      icon: "globo" as LobbyIconName,
                      aria: "Ranqueada contra a IA, valendo rank e Top Regional",
                    },
                  ];
                  const selectedMode =
                    modes.find((m) => m.id === homeMode) ?? modes[2]!;
                  const arenas = [
                    {
                      id: "classica" as const,
                      label: "Neon",
                      img: arenaNeonImg,
                      icon: "raio" as LobbyIconName,
                      color: "#22d3ee",
                    },
                    {
                      id: "ferro-velho" as const,
                      label: "Ferro-Velho",
                      img: arenaFerroVelhoImg,
                      icon: "chave" as LobbyIconName,
                      color: "#fb923c",
                    },
                    {
                      id: "pos-apocalipse" as const,
                      label: "Apocalipse",
                      img: arenaApocalipseImg,
                      icon: "alerta" as LobbyIconName,
                      color: "#a3e635",
                    },
                    {
                      id: "porto-pirata" as const,
                      label: "Porto Pirata",
                      img: arenaPortoPirataImg,
                      icon: "ancora" as LobbyIconName,
                      color: "#f5c04e",
                    },
                  ];
                  // JOGAR no modo BOT abre a tela CONTRA BOT
                  // (arma, dificuldade e arma do bot, pedido
                  // do dono v198) e no modo RANQUEADA abre a
                  // tela RANQUEADA BR pra escolher a arma
                  // antes da busca (v200, igual ao Bot): a
                  // busca só começa no COMEÇAR dentro
                  // dela, com a arma escolhida. X1 Local
                  // também abre a tela do modo pelo JOGAR
                  // (armas/personagem do vermelho), pra nada
                  // sumir: o botão Ajustes abre só as
                  // Configurações, sem tela de modo nenhuma.
                  // SALA X1 é modo selecionável igual
                  // aos outros (v204, nome novo na v205):
                  // apertar nele só seleciona/destaca e o
                  // botão grande vira JOGAR SALA X1;
                  // apertar JOGAR abre a
                  // tela SALA PRIVADA (v201: criar com
                  // código ou entrar com o código do
                  // amigo, sem criar direto; lógica do Duo
                  // intacta, só sem botão no lobby).
                  // Sem
                  // perfil aberto, a trava guarda a intenção
                  // "view": ao entrar na conta, cai na tela
                  // RANQUEADA BR pra escolher a arma, sem
                  // começar a busca sozinho
                  const playSelected = () => {
                    unlockAudio();
                    if (homeMode === "bot") setMenuView("bot");
                    else if (homeMode === "local") setMenuView("local");
                    else if (requireProfileForRanked("view")) {
                      setMenuView("online");
                    }
                  };
                  // Ajustes é só Configurações (v200): nada
                  // de tela de modo, arma ou sala aqui dentro
                  const openSettings = () => {
                    unlockAudio();
                    setMenuView("settings");
                  };
                  return (
                    <>
                      {/* barra superior metálica compacta
                          (referência do dono, v193): esquerda
                          avatar chanfrado na cor da patente,
                          nome, patente com ícone e barra fina
                          de XP + Nv. (tocar abre o perfil; o
                          selo de verificado continua só do
                          perfil verificado); direita pílula de
                          pontos e Ajustes com engrenagem (abre
                          só as Configurações, v200) */}
                      <header className="lobby-topbar">
                        <button
                          type="button"
                          className="lobby-profile"
                          style={
                            { "--rank-color": rank.color } as CSSProperties
                          }
                          aria-label={`Perfil de ${playerName || "Bravo"}${myVerified ? ", verificado de influenciador" : ""}. Patente ${rank.label}${rank.nextLabel ? `, faltam ${fmtPoints(rank.toNext)} pontos pra ${rank.nextLabel}` : ", patente máxima"}. Nível ${lvl.level}, ${lvl.into} de ${lvl.need} XP. Toca pra abrir teu perfil.`}
                          onClick={() => {
                            unlockAudio();
                            setViewedProfile(null);
                            setMenuView("profile");
                          }}
                        >
                          <span className="lobby-avatar-wrap" aria-hidden="true">
                            <span className="lobby-avatar">
                              <CharacterPreview
                                id={equippedId}
                                className="lobby-avatar-img"
                              />
                            </span>
                            {myVerified && <VerifiedHexSeal />}
                          </span>
                          <span className="lobby-profile-text">
                            <b className="lobby-profile-name">
                              {playerName || "Bravo"}
                            </b>
                            <span className="lobby-profile-rank">
                              <RankEmblem
                                name={rank.name}
                                pips={rank.divIdx + 1}
                              />
                              <span>{rank.label}</span>
                            </span>
                            <span className="lobby-profile-xp" aria-hidden="true">
                              <span className="lobby-profile-xp-bar">
                                <span
                                  style={{
                                    width: `${lvl.need > 0 ? Math.min(100, Math.max(3, (lvl.into / lvl.need) * 100)) : 3}%`,
                                  }}
                                />
                              </span>
                              <span className="lobby-profile-level">
                                Nv. {lvl.level}
                              </span>
                            </span>
                          </span>
                        </button>
                        <span
                          className="lobby-points"
                          aria-label={`${fmtPoints(points)} pontos`}
                        >
                          <LobbyIcon name="estrela" />
                          {fmtPoints(points)}
                          <small>Pontos</small>
                        </span>
                        <button
                          type="button"
                          className="lobby-setup-top"
                          aria-label="Ajustes: configurações do jogo, botões, gráficos, FPS, música e conta"
                          onClick={openSettings}
                        >
                          <LobbyIcon name="engrenagem" />
                          <small>Ajustes</small>
                        </button>
                      </header>

                      {/* toast flutuante (some sozinho em 3s,
                          ver efeito do profileMsg): não ocupa
                          espaço no layout nem tapa o soldado */}
                      {profileMsg && (
                        <button
                          type="button"
                          className="profile-home-msg profile-home-toast"
                          aria-label={`${profileMsg} Toca pra fechar o aviso.`}
                          onClick={() => setProfileMsg("")}
                        >
                          {profileMsg}
                        </button>
                      )}
                      {forfeitMsg && (
                        <button
                          type="button"
                          className="forfeit-home-msg"
                          aria-label={`${forfeitMsg} Toca pra fechar o aviso.`}
                          onClick={() => setForfeitMsg("")}
                        >
                          {forfeitMsg} ✖
                        </button>
                      )}
                      {/* erro que sobrou de uma tela de modo
                          aparece aqui mesmo, sem travar o lobby */}
                      {error && (
                        <button
                          type="button"
                          className="forfeit-home-msg"
                          role="alert"
                          aria-label={`${error} Toca pra fechar o aviso.`}
                          onClick={() => setError("")}
                        >
                          {error} ✖
                        </button>
                      )}

                      <div
                        className="lobby-spacer lobby-spacer-top"
                        aria-hidden="true"
                      />

                      {/* atalhos verticais na esquerda
                          (referência v193): Personagens e Top
                          Regional em botões metálicos
                          chanfrados, ícone em cima do nome,
                          sem tapar o rosto nem a arma do
                          herói no centro */}
                      <div className="lobby-side">
                        <button
                          type="button"
                          className="lobby-side-btn"
                          aria-label={`Personagens. O visual equipado agora é ${visualName(equippedVisualId)}. Toca pra trocar de visual.`}
                          onClick={() => {
                            unlockAudio();
                            setMenuView("characters");
                          }}
                        >
                          <LobbyIcon name="dois" />
                          <span>Personagens</span>
                        </button>
                        <button
                          type="button"
                          className="lobby-side-btn"
                          aria-label="Top Regional, classificação dos melhores jogadores"
                          onClick={() => {
                            unlockAudio();
                            setMenuView("ranking");
                          }}
                        >
                          <LobbyIcon name="trofeu" />
                          <span>Top Regional</span>
                        </button>
                        <button
                          type="button"
                          className="lobby-side-btn"
                          aria-label={`Amigos: teu ID, adicionar amigo pelo ID e pedidos de amizade${friendsData && friendsData.incoming.length > 0 ? `. ${friendsData.incoming.length} ${friendsData.incoming.length === 1 ? "pedido esperando" : "pedidos esperando"} resposta` : ""}`}
                          onClick={() => {
                            unlockAudio();
                            setMenuView("friends");
                          }}
                        >
                          <LobbyIcon name="dois" />
                          <span>Amigos</span>
                          {friendsData && friendsData.incoming.length > 0 && (
                            <span className="lobby-side-badge" aria-hidden="true">
                              {friendsData.incoming.length}
                            </span>
                          )}
                        </button>
                      </div>

                      <div className="lobby-spacer" aria-hidden="true" />

                      {/* logo metálico abaixo do personagem,
                          sem cobrir o rosto nem a arma: RUSH
                          branco/prata e STRIKE vermelho,
                          empilhados como na referência */}
                      <div className="lobby-title">
                        <h1 className="game-title hero-title">
                          <span className="a">RUSH</span>
                          <span className="b">STRIKE</span>
                        </h1>
                        <p className="lobby-offline-tag">OFFLINE</p>
                      </div>

                      {/* painel de baixo: mapa, modo e JOGAR */}
                      <div
                        className={`lobby-dock${homeMode === "bot" ? " has-difficulty" : ""}`}
                      >
                        <div className="lobby-dock-head">
                          <span>Arena da 1ª rodada</span>
                          <small>Muda a cada rodada</small>
                        </div>
                        <div
                          className="lobby-arenas"
                          role="group"
                          aria-label="Escolher a arena de combate"
                        >
                          {arenas.map((a) => (
                            <button
                              key={a.id}
                              type="button"
                              className={`lobby-arena${arena === a.id ? " on" : ""}`}
                              style={
                                { "--map-color": a.color } as CSSProperties
                              }
                              aria-pressed={arena === a.id}
                              aria-label={`Arena ${a.label}${arena === a.id ? ", selecionada" : ""}`}
                              onClick={() => {
                                unlockAudio();
                                pickArena(a.id);
                              }}
                            >
                              <img
                                src={a.img}
                                alt=""
                                aria-hidden="true"
                                className="lobby-arena-img"
                              />
                              <span className="lobby-arena-name">
                                {a.label}
                              </span>
                              {arena === a.id && (
                                <span
                                  className="lobby-arena-check"
                                  aria-hidden="true"
                                >
                                  <LobbyIcon name="check" />
                                </span>
                              )}
                            </button>
                          ))}
                        </div>

                        <div className="lobby-dock-head lobby-modes-head">
                          <span>Modo de jogo</span>
                        </div>
                        <div
                          className="lobby-modes"
                          role="group"
                          aria-label="Escolher o modo de jogo"
                        >
                          {modes.map((m) => (
                            <button
                              key={m.id}
                              type="button"
                              className={`lobby-mode mode-${m.id}${homeMode === m.id ? " on" : ""}`}
                              aria-pressed={homeMode === m.id}
                              aria-label={`${m.aria}${homeMode === m.id ? ", modo selecionado" : ""}`}
                              onClick={() => {
                                unlockAudio();
                                setHomeMode(m.id);
                              }}
                            >
                              <LobbyIcon name={m.icon} />
                              <b>{m.label}</b>
                              <small>{m.sub}</small>
                            </button>
                          ))}
                          {/* Rush Strike Offline: BOT, X1
                              LOCAL e RANQUEADA contra a IA —
                              sem Sala X1 online neste jogo */}
                        </div>

                        {homeMode === "bot" && (
                          <div
                            className="lobby-difficulty"
                            role="group"
                            aria-label="Nível do Bot"
                          >
                            <span className="lobby-difficulty-label">
                              Nível do Bot
                            </span>
                            {(
                              [
                                ["facil", "Fácil"],
                                ["normal", "Normal"],
                                ["dificil", "Difícil"],
                              ] as [Difficulty, string][]
                            ).map(([value, label]) => (
                              <button
                                key={value}
                                type="button"
                                className={`lobby-difficulty-btn${difficulty === value ? " on" : ""}`}
                                aria-pressed={difficulty === value}
                                aria-label={`Nível do Bot ${label}${difficulty === value ? ", selecionado" : ""}`}
                                onClick={() => {
                                  unlockAudio();
                                  pickDifficulty(value);
                                }}
                              >
                                {label}
                              </button>
                            ))}
                          </div>
                        )}

                        <div className="lobby-play-row">
                          <button
                            type="button"
                            className="lobby-play"
                            aria-label={
                              homeMode === "bot"
                                ? "Jogar contra o Bot: escolher arma e dificuldade"
                                : homeMode === "online"
                                  ? "Jogar Ranqueada contra a IA: escolher a arma antes de começar"
                                  : `Jogar ${selectedMode.aria}`
                            }
                            onClick={playSelected}
                          >
                            <LobbyIcon name="play" className="lobby-play-icon" />
                            <span className="lobby-play-text">
                              <b>JOGAR</b>
                              <small>{selectedMode.label}</small>
                            </span>
                          </button>
                        </div>
                      </div>

                      {/* crédito e versão discretos no rodapé
                          da tela inicial, longe do logo */}
                      <p className="lobby-footer-credit">
                        Jogo criado por Daniel Serra · {GAME_VERSION}
                      </p>
                    </>
                  );
                })()}
              </div>
            </>
          )}

          {menuView !== "home" && (
            <>
              <div className={`menu-screen-head view-${menuView}`}>
              <div className="menu-topbar">
                <button
                  type="button"
                  className="back-btn"
                  aria-label={
                    menuView === "profile" && viewedProfile
                      ? viewedProfile.returnTo === "friends"
                        ? "Voltar aos Amigos"
                        : "Voltar ao Top Regional"
                      : "Voltar ao menu"
                  }
                  onClick={() => {
                    unlockAudio();
                    if (searching) cancelMatchmaking();
                    if (menuView === "profile" && viewedProfile) {
                      setMenuView(viewedProfile.returnTo);
                      setViewedProfile(null);
                    } else {
                      setViewedProfile(null);
                      setMenuView("home");
                    }
                    setError("");
                  }}
                >
                  <span aria-hidden="true">‹</span> VOLTAR
                </button>
              </div>

              {menuView === "bot" && (
                <h1 className="game-title small">
                  <span className="a">CONTRA</span> BOT
                </h1>
              )}
              {menuView === "duo" && (
                <>
                  <h1 className="game-title small">
                    MODO <span className="a">DUO</span>
                  </h1>
                  <p className="sub">
                    2 contra 2: tu e teu parceiro contra dois rivais
                  </p>
                </>
              )}
              {menuView === "local" && (
                <h1 className="game-title small">
                  X1 <span className="a">LOCAL</span>
                </h1>
              )}
              {menuView === "online" && (
                <h1 className="game-title small ranked-title">
                  RANQUEADA <span className="a">BR</span>
                </h1>
              )}
              {menuView === "ranking" && (
                <h1 className="game-title small">
                  ⭐ TOP <span className="a">REGIONAL</span>
                </h1>
              )}
              {menuView === "friends" && (
                <h1 className="game-title small">
                  MEUS <span className="a">AMIGOS</span>
                </h1>
              )}
              {menuView === "profile" && (
                <h1 className="game-title small">
                  {viewedProfile ? "PERFIL DO" : "MEU"}{" "}
                  <span className="a">
                    {viewedProfile ? "JOGADOR" : "PERFIL"}
                  </span>
                </h1>
              )}
              {menuView === "characters" && (
                <h1 className="game-title small">
                  PERSONAGENS
                </h1>
              )}
              {menuView === "settings" && (
                <h1 className="game-title small">
                  AJUSTES
                </h1>
              )}
              </div>
              {menuView === "characters" && (
                <p className="sub characters-sub">
                  Escolha seu visual — visível para todos os jogadores.
                </p>
              )}

              <div className="menu-col">
                {menuView === "characters" && (
                  <section
                    className="card characters"
                    aria-label="Equipar visual"
                  >
                    {/* filtro simples: Todos | Liberados |
                        Bloqueados */}
                    <div
                      className="seg visual-filter"
                      role="group"
                      aria-label="Filtrar visuais"
                    >
                      {(
                        [
                          ["todos", "TODOS"],
                          ["liberados", "LIBERADOS"],
                          ["bloqueados", "BLOQUEADOS"],
                        ] as const
                      ).map(([value, label]) => (
                        <button
                          key={value}
                          type="button"
                          className={visualFilter === value ? "on" : ""}
                          aria-pressed={visualFilter === value}
                          aria-label={`Mostrar visuais: ${label}`}
                          onClick={() => {
                            unlockAudio();
                            setVisualFilter(value);
                          }}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                    {/* grade unificada: soldados e skins juntos,
                        dos liberados/comuns até os lendários;
                        um visual equipado por vez */}
                    <div className="character-grid">
                      {VISUALS.filter((v) => {
                        const locked = !visualUnlocked(
                          v,
                          points,
                          onlineWins,
                        );
                        return visualFilter === "todos"
                          ? true
                          : visualFilter === "liberados"
                            ? !locked
                            : locked;
                      }).map((v) => {
                        const locked = !visualUnlocked(
                          v,
                          points,
                          onlineWins,
                        );
                        const selected = equippedVisualId === v.id;
                        // soldados também levam a tag COMUM
                        // no card (só visual; o dado segue
                        // sem raridade como sempre foi)
                        const displayRarity = v.rarity ?? "COMUM";
                        const rarityClass =
                          v.rarity === "LENDÁRIA"
                            ? "lendaria"
                            : v.rarity === "ÉPICA"
                              ? "epica"
                              : v.rarity === "RARA"
                                ? "rara"
                                : "comum";
                        return (
                          <button
                            key={v.id}
                            type="button"
                            className={`character-card rarity-${rarityClass}${selected ? " on" : ""}${locked ? " locked" : ""}${v.id === "soldado-verde" ? " green" : ""}${v.id === "dourada" ? " gold" : ""}${v.id === "ninja" ? " ninja" : ""}`}
                            aria-pressed={selected}
                            aria-label={
                              locked
                                ? `${v.name}${v.rarity ? `, ${v.rarity.toLowerCase()}` : ""}, bloqueado. Libera chegando na patente ${v.unlockRank}, com ${fmtPoints(v.unlockPoints)} pontos${v.unlockWins !== null ? `, ou vencendo ${v.unlockWins} partidas na Ranqueada (tu tem ${onlineWins})` : ""}. Faltam ${fmtPoints(Math.max(0, v.unlockPoints - points))} pontos.`
                                : selected
                                  ? `${v.name}${v.rarity ? `, ${v.rarity.toLowerCase()}` : ""}, visual equipado agora`
                                  : `Equipar ${v.name}${v.rarity ? `, ${v.rarity.toLowerCase()}` : ""}`
                            }
                            onClick={() => {
                              unlockAudio();
                              if (!locked) pickVisual(v);
                            }}
                          >
                            {/* tag de raridade no canto do
                                card, sem cobrir coroa, orelha
                                nem antena do boneco */}
                            <span
                              className="character-card-top"
                              aria-hidden="true"
                            >
                              <span
                                className={`character-tag rarity-${rarityClass}`}
                              >
                                {locked && <LobbyIcon name="cadeado" />}
                                {displayRarity}
                              </span>
                            </span>
                            <span
                              className={`skin-aura-stage ${v.id === "dourada" ? "skin-aura-dourada" : v.id === "ninja" ? "skin-aura-ninja" : "skin-aura-padrao"}`}
                              aria-hidden="true"
                            >
                              {(v.id === "dourada" || v.id === "ninja") && (
                                <>
                                  <i className="skin-spark s1" />
                                  <i className="skin-spark s2" />
                                  <i className="skin-spark s3" />
                                  <i className="skin-spark s4" />
                                </>
                              )}
                              <CharacterPreview
                                id={v.preview}
                                className={`character-card-img${v.id === "dourada" ? " skin-fx-dourada" : v.id === "ninja" ? " skin-fx-ninja" : ""}`}
                              />
                            </span>
                            <b>{v.name}</b>
                            <span className="character-card-status">
                              {locked ? (
                                <>
                                  <LobbyIcon name="cadeado" />
                                  {`${v.unlockRank} · faltam ${fmtPoints(Math.max(0, v.unlockPoints - points))} pts`}
                                </>
                              ) : selected ? (
                                "✓ EQUIPADO"
                              ) : (
                                "EQUIPAR"
                              )}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                    {visualFilter === "bloqueados" &&
                      VISUALS.every((v) =>
                        visualUnlocked(v, points, onlineWins),
                      ) && (
                        <p className="card-note characters-note">
                          Nenhum visual bloqueado — tu liberou todos!
                        </p>
                      )}
                    <p className="card-note characters-note">
                      Visuais são só aparência — mesma vida, arma e escudo.
                    </p>
                  </section>
                )}

                {menuView === "online" && (
                  <section
                    className="card c1 ranked-screen"
                    aria-label="Ranqueada contra a IA"
                  >
                    {searching ? (
                      <div className="ranked-searching">
                        <p
                          className="card-note search-note"
                          role="timer"
                          aria-label={`Entrando na partida contra a IA em ${Math.max(1, 10 - searchSecs)} segundos`}
                        >
                          Entrando na partida…
                        </p>
                        <div className="ranked-countdown" aria-hidden="true">
                          {Math.max(1, 10 - searchSecs)}
                        </div>
                        <button
                          type="button"
                          className="ghost wide ranked-cancel"
                          onClick={cancelMatchmaking}
                        >
                          ✖ CANCELAR
                        </button>
                      </div>
                    ) : (
                      <>
                        {/* banner metálico da patente com as
                            pílulas curtas de pontos da patente
                            atual (valores reais do rankOf) */}
                        <div
                          className="ranked-banner"
                          style={
                            {
                              "--ranked-rank-color": rankOf(points).color,
                            } as CSSProperties
                          }
                        >
                          <RankEmblem
                            name={rankOf(points).name}
                            pips={rankOf(points).divIdx + 1}
                            className="ranked-banner-emblem"
                          />
                          <div className="ranked-banner-text">
                            <b>{rankOf(points).label}</b>
                            <span>{fmtPoints(points)} Pontos · valendo rank</span>
                          </div>
                          <div className="ranked-pills">
                            <span className="ranked-pill win">
                              Vitória +{rankOf(points).win}
                            </span>
                            <span className="ranked-pill loss">
                              Derrota −{rankOf(points).loss}
                            </span>
                            <span className="ranked-pill loss">
                              Abandono −{rankOf(points).loss}
                            </span>
                          </div>
                        </div>
                        <span className="field-label ranked-weapon-label">
                          SUA ARMA
                        </span>
                        {weaponSeg(weapon, pickWeapon, "Sua arma", true)}
                        {!hasProfile && (
                          <p className="card-note ranked-profile-note">
                            Pra jogar a Ranqueada é só entrar com teu
                            nome e senha: toca em COMEÇAR.
                          </p>
                        )}
                        <button
                          type="button"
                          className="big ranked-play"
                          disabled={busy}
                          onClick={() => startRankedOffline()}
                        >
                          <LobbyIcon name="globo" />
                          COMEÇAR
                        </button>
                      </>
                    )}
                  </section>
                )}

                {menuView === "local" && (
                  <section
                    className="card local local-screen"
                    aria-label="X1 Local — dois jogadores no mesmo dispositivo"
                  >
                    {/* miniatura limpa da arena da 1ª rodada,
                        igual à do Contra Bot, sem texto longo */}
                    <div className="bot-arena local-arena">
                      <img
                        src={
                          {
                            classica: arenaNeonImg,
                            "ferro-velho": arenaFerroVelhoImg,
                            "pos-apocalipse": arenaApocalipseImg,
                            "porto-pirata": arenaPortoPirataImg,
                          }[arena]
                        }
                        alt=""
                        aria-hidden="true"
                      />
                      <span>
                        <small>1ª RODADA</small>
                        <b>
                          {
                            {
                              classica: "Arena Neon",
                              "ferro-velho": "Ferro-Velho",
                              "pos-apocalipse": "Apocalipse",
                              "porto-pirata": "Porto Pirata",
                            }[arena]
                          }
                        </b>
                        <small>Muda a cada rodada</small>
                      </span>
                    </div>
                    <p className="card-note local-note">
                      Azul embaixo, vermelho em cima · amistoso, sem rank
                    </p>
                    <span className="field-label local-label-blue">
                      ARMA DO AZUL · EMBAIXO
                    </span>
                    <div className="local-weapons-blue">
                      {weaponSeg(weapon, pickWeapon, "Arma do azul", true)}
                    </div>
                    <span className="field-label local-label-red">
                      ARMA DO VERMELHO · EM CIMA
                    </span>
                    <div className="local-weapons-red">
                      {weaponSeg(
                        redWeapon,
                        pickRedWeapon,
                        "Arma do vermelho",
                        true,
                      )}
                    </div>
                    <span className="field-label local-label-blue">
                      PERSONAGEM DO AZUL · EMBAIXO
                    </span>
                    <div
                      className="character-mini-row local-characters-blue"
                      role="group"
                      aria-label="Personagem do azul"
                    >
                      {/* lista inteira de Personagens pro
                          azul (dono da conta): Ninja e Rei
                          Dourado entram pelo cadeado da
                          patente, igual à tela Personagens;
                          tocar equipa nele e vale na partida */}
                      {VISUALS.map((v) => {
                        const blueLocked = !visualUnlocked(
                          v,
                          points,
                          onlineWins,
                        );
                        const blueEquipped = equippedVisualId === v.id;
                        return (
                          <button
                            key={v.id}
                            type="button"
                            className={`character-mini${blueEquipped ? " on" : ""}${blueLocked ? " locked" : ""}`}
                            aria-pressed={blueEquipped}
                            aria-label={
                              blueLocked
                                ? `${v.name} do azul, bloqueado. Libera chegando na patente ${v.unlockRank}, com ${fmtPoints(v.unlockPoints)} pontos${v.unlockWins !== null ? `, ou vencendo ${v.unlockWins} partidas na Ranqueada` : ""}.`
                                : `Azul equipa ${v.name}`
                            }
                            onClick={() => {
                              unlockAudio();
                              if (!blueLocked) pickVisual(v);
                            }}
                          >
                            {blueEquipped && (
                              <span
                                className="weapon-check character-check"
                                aria-hidden="true"
                              >
                                <LobbyIcon name="check" />
                              </span>
                            )}
                            <CharacterPreview
                              id={v.preview}
                              className="character-mini-img"
                            />
                            <small>
                              {blueLocked ? (
                                <>
                                  <LobbyIcon name="cadeado" />
                                  {v.unlockRank}
                                </>
                              ) : (
                                v.short
                              )}
                            </small>
                          </button>
                        );
                      })}
                    </div>
                    <span className="field-label local-label-red">
                      PERSONAGEM DO VERMELHO · EM CIMA
                    </span>
                    <div
                      className="character-mini-row local-characters-red"
                      role="group"
                      aria-label="Personagem do vermelho"
                    >
                      {/* mesma lista unificada de Personagens,
                          sem Ninja/Rei Dourado (prêmio de
                          patente do jogador) */}
                      {VISUALS.filter(
                        (v) => v.id !== "dourada" && v.id !== "ninja",
                      ).map((v) => {
                        const redLocked = !visualUnlocked(
                          v,
                          points,
                          onlineWins,
                        );
                        const redEquipped =
                          resolveLoadout(
                            redCharacter,
                            "padrao",
                            points,
                            onlineWins,
                          ).character === v.preview;
                        return (
                          <button
                            key={v.id}
                            type="button"
                            className={`character-mini${redEquipped ? " on" : ""}${redLocked ? " locked" : ""}`}
                            aria-pressed={redEquipped}
                            aria-label={
                              redLocked
                                ? `${v.name} do vermelho, bloqueado. Libera chegando na patente ${v.unlockRank}, com ${fmtPoints(v.unlockPoints)} pontos${v.unlockWins !== null ? `, ou vencendo ${v.unlockWins} partidas na Ranqueada` : ""}.`
                                : `Vermelho equipa ${v.name}`
                            }
                            onClick={() => {
                              unlockAudio();
                              if (!redLocked) pickRedCharacter(v.preview);
                            }}
                          >
                            {redEquipped && (
                              <span
                                className="weapon-check character-check"
                                aria-hidden="true"
                              >
                                <LobbyIcon name="check" />
                              </span>
                            )}
                            <CharacterPreview
                              id={v.preview}
                              className="character-mini-img"
                            />
                            <small>
                              {redLocked ? (
                                <>
                                  <LobbyIcon name="cadeado" />
                                  {v.unlockRank}
                                </>
                              ) : (
                                v.short
                              )}
                            </small>
                          </button>
                        );
                      })}
                    </div>
                    <button
                      type="button"
                      className="big ranked-play local-play"
                      aria-label="Jogar X1 Local"
                      onClick={startLocal}
                    >
                      <LobbyIcon name="play" />
                      JOGAR X1 LOCAL
                    </button>
                  </section>
                )}

                {menuView === "bot" && (
                  <section className="card bot bot-screen" aria-label="Contra Bot">
                    {/* miniatura limpa da arena da 1ª rodada,
                        sem texto longo (pedido do dono v198) */}
                    <div className="bot-arena">
                      <img
                        src={
                          {
                            classica: arenaNeonImg,
                            "ferro-velho": arenaFerroVelhoImg,
                            "pos-apocalipse": arenaApocalipseImg,
                            "porto-pirata": arenaPortoPirataImg,
                          }[arena]
                        }
                        alt=""
                        aria-hidden="true"
                      />
                      <span>
                        <small>1ª RODADA</small>
                        <b>
                          {
                            {
                              classica: "Arena Neon",
                              "ferro-velho": "Ferro-Velho",
                              "pos-apocalipse": "Apocalipse",
                              "porto-pirata": "Porto Pirata",
                            }[arena]
                          }
                        </b>
                        <small>Muda a cada rodada</small>
                      </span>
                    </div>
                    <span className="field-label">SUA ARMA</span>
                    {weaponSeg(weapon, pickWeapon, "Sua arma", true)}
                    <span className="field-label">DIFICULDADE</span>
                    <div
                      className="seg settings-seg bot-difficulty"
                      role="group"
                      aria-label="Dificuldade do bot"
                    >
                      {(
                        [
                          ["facil", "Fácil"],
                          ["normal", "Normal"],
                          ["dificil", "Difícil"],
                        ] as [Difficulty, string][]
                      ).map(([value, label]) => (
                        <button
                          key={value}
                          type="button"
                          className={difficulty === value ? "on" : ""}
                          aria-pressed={difficulty === value}
                          aria-label={`Dificuldade ${label}${difficulty === value ? ", selecionada" : ""}`}
                          onClick={() => {
                            unlockAudio();
                            pickDifficulty(value);
                          }}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                    <span className="field-label">ARMA DO BOT</span>
                    {weaponSeg(robotWeapon, setRobotWeapon, "Arma do bot", true)}
                    <button
                      type="button"
                      className="big ranked-play bot-play"
                      aria-label="Jogar contra o Bot"
                      onClick={() => startBot()}
                    >
                      <LobbyIcon name="play" />
                      JOGAR
                    </button>
                  </section>
                )}

                {menuView === "duo" && (
                  <section className="card bot" aria-label="Modo Duo">
                    <p className="card-note">
                      🫂 <b>Teu duo (azul):</b> tu + um parceiro bot do teu
                      lado. <b>Duo rival (vermelho):</b> dois bots contra
                      vocês. A rodada só acaba quando um duo inteiro cai —
                      caiu teu parceiro, tu continua sozinho contra os dois!
                      Amistoso: não perfil ponto nem patente.
                    </p>
                    <p className="card-note">
                      1ª rodada: <b>{ARENA_LABEL[arena]}</b> (troca na tela inicial) — depois a arena muda a cada rodada, rodando pelas 4!
                    </p>
                    <span className="field-label">Sua arma</span>
                    {weaponSeg(weapon, pickWeapon, "Sua arma")}
                    <span className="field-label">Dificuldade dos bots</span>
                    <div className="seg" role="group" aria-label="Dificuldade dos bots do Duo">
                      {(
                        [
                          ["facil", "Fácil"],
                          ["normal", "Normal"],
                          ["dificil", "Difícil"],
                        ] as [Difficulty, string][]
                      ).map(([value, label]) => (
                        <button
                          key={value}
                          type="button"
                          className={difficulty === value ? "on" : ""}
                          aria-pressed={difficulty === value}
                          onClick={() => {
                            unlockAudio();
                            pickDifficulty(value);
                          }}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                    <span className="field-label">Arma do parceiro e dos rivais</span>
                    {weaponSeg(robotWeapon, setRobotWeapon, "Arma dos bots do Duo")}
                    <button type="button" className="big" onClick={() => startDuo()}>
                      ▶ JOGAR DUO 2x2
                    </button>
                  </section>
                )}

                {menuView === "friends" && (
                  <section className="card friends-screen" aria-label="Amigos">
                    <div className="player-id-panel">
                      <span className="field-label">MEU ID</span>
                      <div className="player-id-row">
                        <b className="player-id-value">
                          {myPlayerId ?? "—"}
                        </b>
                        <button
                          type="button"
                          className="ghost player-id-copy"
                          disabled={!myPlayerId}
                          aria-label={
                            myPlayerId
                              ? `Copiar meu ID ${myPlayerId}`
                              : "Copiar meu ID"
                          }
                          onClick={() => void copyPlayerId()}
                        >
                          <LobbyIcon
                            name={copiedPlayerId === myPlayerId && myPlayerId ? "check" : "copiar"}
                          />
                          {copiedPlayerId === myPlayerId && myPlayerId ? "COPIADO" : "COPIAR"}
                        </button>
                      </div>
                    </div>

                    <span className="field-label">ADICIONAR AMIGO</span>
                    <form
                      className="friend-search-row"
                      onSubmit={(e) => {
                        e.preventDefault();
                        void searchFriend();
                      }}
                    >
                      <input
                        className="code-input friend-id-input"
                        inputMode="numeric"
                        autoComplete="off"
                        aria-label="ID do amigo"
                        placeholder="ID do amigo"
                        value={friendIdDraft}
                        onChange={(e) => {
                          setFriendIdDraft(
                            e.target.value.replace(/\D/g, "").slice(0, 9),
                          );
                          setFriendSearch(null);
                        }}
                      />
                      <button
                        type="submit"
                        className="big friend-search-btn"
                        disabled={friendActionBusy}
                      >
                        {friendActionBusy ? "BUSCANDO…" : "BUSCAR"}
                      </button>
                    </form>
                    {friendsError && (
                      <p role="alert" className="menu-error">
                        {friendsError}
                      </p>
                    )}
                    {friendsMsg && (
                      <p className="card-note" aria-live="polite">
                        {friendsMsg}
                      </p>
                    )}
                    {friendSearch?.player && (
                      <ul className="friend-list" aria-label="Resultado da busca">
                        <FriendRow card={friendSearch.player} onOpenProfile={openFriendProfile}>
                          {friendSearch.relation === "none" && (
                            <button
                              type="button"
                              className="big friend-act"
                              disabled={friendActionBusy}
                              aria-label={`Adicionar ${friendSearch.player.name} como amigo`}
                              onClick={() =>
                                void friendAction(
                                  (profileKey) =>
                                    api.sendFriendRequest({
                                      profileKey,
                                      playerId: friendSearch.player!.playerId,
                                    }),
                                  (res) =>
                                    `Pedido enviado pra ${res.player?.name ?? "teu amigo"}! Quando ele aceitar, ele entra na tua lista.`,
                                )
                              }
                            >
                              ADICIONAR
                            </button>
                          )}
                          {friendSearch.relation === "pending_out" && (
                            <span className="friend-state">PEDIDO ENVIADO</span>
                          )}
                          {friendSearch.relation === "pending_in" && (
                            <button
                              type="button"
                              className="big friend-act"
                              disabled={friendActionBusy}
                              aria-label={`Aceitar o pedido de ${friendSearch.player.name}`}
                              onClick={() =>
                                void friendAction(
                                  (profileKey) =>
                                    api.respondFriendRequest({
                                      profileKey,
                                      playerId: friendSearch.player!.playerId,
                                      accept: true,
                                    }),
                                  (res) =>
                                    `${res.player?.name ?? "Ele"} agora é teu amigo!`,
                                )
                              }
                            >
                              ACEITAR
                            </button>
                          )}
                          {friendSearch.relation === "friend" && (
                            <span className="friend-state">JÁ É TEU AMIGO</span>
                          )}
                          {friendSearch.relation === "self" && (
                            <span className="friend-state">ESSE É VOCÊ</span>
                          )}
                        </FriendRow>
                      </ul>
                    )}

                    <div className="rank-head">
                      <span className="field-label">
                        PEDIDOS RECEBIDOS
                        {friendsData && friendsData.incoming.length > 0
                          ? ` (${friendsData.incoming.length})`
                          : ""}
                      </span>
                      <button
                        type="button"
                        className="ghost rank-refresh"
                        disabled={friendsBusy}
                        aria-label="Atualizar amigos e pedidos"
                        onClick={() => {
                          unlockAudio();
                          void loadFriends();
                        }}
                      >
                        <LobbyIcon name="atualizar" />
                        {friendsBusy ? "…" : "Atualizar"}
                      </button>
                    </div>
                    {friendsData && friendsData.incoming.length === 0 && (
                      <p className="card-note">Nenhum pedido esperando.</p>
                    )}
                    {friendsData && friendsData.incoming.length > 0 && (
                      <ul className="friend-list" aria-label="Pedidos de amizade recebidos">
                        {friendsData.incoming.map((card) => (
                          <FriendRow key={card.playerId} card={card} onOpenProfile={openFriendProfile}>
                            <span className="friend-actions">
                              <button
                                type="button"
                                className="big friend-act"
                                disabled={friendActionBusy}
                                aria-label={`Aceitar o pedido de ${card.name}`}
                                onClick={() =>
                                  void friendAction(
                                    (profileKey) =>
                                      api.respondFriendRequest({
                                        profileKey,
                                        playerId: card.playerId,
                                        accept: true,
                                      }),
                                    (res) =>
                                      `${res.player?.name ?? card.name} agora é teu amigo!`,
                                  )
                                }
                              >
                                ACEITAR
                              </button>
                              <button
                                type="button"
                                className="ghost friend-act"
                                disabled={friendActionBusy}
                                aria-label={`Recusar o pedido de ${card.name}`}
                                onClick={() =>
                                  void friendAction(
                                    (profileKey) =>
                                      api.respondFriendRequest({
                                        profileKey,
                                        playerId: card.playerId,
                                        accept: false,
                                      }),
                                    () => `Pedido de ${card.name} recusado.`,
                                  )
                                }
                              >
                                RECUSAR
                              </button>
                            </span>
                          </FriendRow>
                        ))}
                      </ul>
                    )}

                    <span className="field-label">
                      MEUS AMIGOS
                      {friendsData
                        ? ` (${friendsData.friends.length})`
                        : ""}
                    </span>
                    {!friendsData && (
                      <p className="card-note">Carregando teus amigos…</p>
                    )}
                    {friendsData && friendsData.friends.length === 0 && (
                      <p className="card-note">
                        Ainda sem amigos aqui. Pede o ID do teu amigo e
                        adiciona ele aqui em cima!
                      </p>
                    )}
                    {friendsData && friendsData.friends.length > 0 && (
                      <ul className="friend-list" aria-label="Meus amigos">
                        {friendsData.friends.map((card) => (
                          <FriendRow key={card.playerId} card={card} onOpenProfile={openFriendProfile}>
                            <button
                              type="button"
                              className="ghost friend-act"
                              disabled={friendActionBusy}
                              aria-label={`Remover ${card.name} dos amigos`}
                              onClick={() =>
                                void friendAction(
                                  (profileKey) =>
                                    api.removeFriend({
                                      profileKey,
                                      playerId: card.playerId,
                                    }),
                                  () => `${card.name} saiu da tua lista de amigos.`,
                                )
                              }
                            >
                              REMOVER
                            </button>
                          </FriendRow>
                        ))}
                      </ul>
                    )}

                    {friendsData && friendsData.outgoing.length > 0 && (
                      <>
                        <span className="field-label">PEDIDOS ENVIADOS</span>
                        <ul className="friend-list" aria-label="Pedidos de amizade enviados">
                          {friendsData.outgoing.map((card) => (
                            <FriendRow key={card.playerId} card={card} onOpenProfile={openFriendProfile}>
                              <span className="friend-actions">
                                <span className="friend-state">PENDENTE</span>
                                <button
                                  type="button"
                                  className="ghost friend-act"
                                  disabled={friendActionBusy}
                                  aria-label={`Cancelar o pedido pra ${card.name}`}
                                  onClick={() =>
                                    void friendAction(
                                      (profileKey) =>
                                        api.removeFriend({
                                          profileKey,
                                          playerId: card.playerId,
                                        }),
                                      () => `Pedido pra ${card.name} cancelado.`,
                                    )
                                  }
                                >
                                  CANCELAR
                                </button>
                              </span>
                            </FriendRow>
                          ))}
                        </ul>
                      </>
                    )}
                  </section>
                )}

                {menuView === "ranking" && (
                  <section className="card ranking" aria-label="Top Regional de jogadores">
                    {(() => {
                      const rank = rankOf(points);
                      return (
                        <>
                          {/* teu banner da patente no Top Regional */}
                          <RankBanner
                            points={points}
                            name={playerName || "Bravo"}
                            verified={myVerified}
                            level={profileLevel(profileXp).level}
                          />
                          <p className="card-note rank-me">
                            Você: {rank.label} · ⭐ {fmtPoints(points)}{" "}
                            pontos
                            {leaderboard?.myPosition
                              ? ` · posição #${leaderboard.myPosition} no Top Regional`
                              : leaderboard
                                ? " · joga a Ranqueada pra entrar no Top Regional"
                                : ""}
                            {rank.nextLabel
                              ? ` · faltam ${fmtPoints(rank.toNext)} pontos pra ${rank.nextLabel}`
                              : " · patente máxima"}
                          </p>
                        </>
                      );
                    })()}
                    <p className="card-note">
                      O Top Regional é a disputa entre jogadores de
                      verdade: todo mundo joga a Ranqueada contra a IA
                      e quem tem mais pontos fica na frente. Treino
                      contra o robô, X1 Local e sala por código são
                      amistosos e não contam pontos!
                    </p>
                    {rankError && (
                      <p role="alert" className="menu-error">
                        {rankError}
                      </p>
                    )}
                    <span className="field-label">👤 Teu perfil</span>
                    <p className="card-note">
                      Teu perfil fica salvo neste celular: patente,
                      pontos e HUD continuam aqui toda vez que abrir
                      o jogo neste aparelho.
                    </p>
                    {savedProfileKey ? (
                      <>
                        <p className="card-note">
                          ✅ Perfil aberto neste celular
                          {playerName ? (
                            <>
                              :{" "}
                              <b>
                                {myVerified && <VerifiedBadge />}
                                {playerName}
                              </b>
                            </>
                          ) : (
                            ""
                          )}{" "}
                          · patente e pontos salvando sozinhos a cada
                          partida.
                          {myVerified &&
                            " Teu selo de verificado de influenciador aparece do lado do teu nome no ranking, no menu e nas partidas — só o teu perfil tem esse selo."}
                        </p>
                        <button
                          type="button"
                          className="ghost wide"
                          onClick={switchProfiles}
                        >
                          Trocar de conta
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        className="big"
                        onClick={() => {
                          unlockAudio();
                          switchProfiles();
                        }}
                      >
                        ▶ ENTRAR / CRIAR CONTA
                      </button>
                    )}
                    {profileError && (
                      <p role="alert" className="menu-error">
                        {profileError}
                      </p>
                    )}
                    {profileMsg && (
                      <p className="card-note" aria-live="polite">
                        {profileMsg}
                      </p>
                    )}
                    <div className="rank-head">
                      <span>
                        {leaderboard
                          ? `🟢 ${leaderboard.onlineNow} online agora · ${leaderboard.totalPlayers} ${leaderboard.totalPlayers === 1 ? "jogador" : "jogadores"} no ranking`
                          : "Buscando os melhores do servidor…"}
                      </span>
                      <button
                        type="button"
                        className="ghost rank-refresh"
                        disabled={rankBusy}
                        onClick={() => void refreshLeaderboard()}
                      >
                        {rankBusy ? "…" : "🔄 Atualizar"}
                      </button>
                    </div>
                    {leaderboard && leaderboard.players.length === 0 && (
                      <p className="card-note">
                        Ninguém entrou no ranking ainda — entra com teu
                        nome aqui em cima e seja o primeiro do top global!
                      </p>
                    )}
                    {leaderboard && leaderboard.players.length > 0 && (
                      <>
                      <p className="card-note">
                        👆 Toca num jogador pra ver o perfil dele:
                        ID, partidas jogadas, vitórias e derrotas
                        na Ranqueada.
                      </p>
                      <ol className="rank-list">
                        {leaderboard.players.map((p, i) => {
                          const played = p.wins + p.losses;
                          return (
                            <li key={`${p.name}-${i}`} className={p.me ? "me" : ""}>
                              <button
                                type="button"
                                className="rank-row-btn"
                                aria-label={`Ver o perfil de ${p.name}${p.me ? " (você)" : ""}: posição ${i + 1}, ${p.rank}, ${fmtPoints(p.points)} pontos${p.playerId ? `, ID ${p.playerId}` : ""}, ${countryName(p.country)}, ${played} partidas jogadas na Ranqueada, ${p.wins} vitórias e ${p.losses} derrotas. Toca pra abrir.`}
                                onClick={() => {
                                  unlockAudio();
                                  setFriendsMsg("");
                                  if (p.me) {
                                    setViewedProfile(null);
                                  } else {
                                    setViewedProfile({
                                      name: p.name,
                                      points: p.points,
                                      verified: p.verified,
                                      wins: p.wins,
                                      losses: p.losses,
                                      country: p.country,
                                      level: p.level,
                                      playerId: p.playerId,
                                      position: i + 1,
                                      returnTo: "ranking",
                                    });
                                  }
                                  setMenuView("profile");
                                }}
                              >
                                <span className="rank-pos" aria-hidden="true">
                                  {i === 0 ? "🥇" : i === 1 ? "🥈" : i === 2 ? "🥉" : `#${i + 1}`}
                                </span>
                                <span className="rank-name">
                                  {p.verified && <VerifiedBadge />}
                                  <span className="rank-name-text">
                                    {countryFlag(p.country)} {p.name}
                                  </span>
                                  {p.me && (
                                    <span className="rank-you">(você)</span>
                                  )}
                                </span>
                                {/* banner da patente do jogador */}
                                <RankBanner points={p.points} size="sm" />
                                <span className="rank-points">
                                  ⭐ {fmtPoints(p.points)}
                                </span>
                              </button>
                            </li>
                          );
                        })}
                      </ol>
                      </>
                    )}
                    {leaderboard?.myPosition &&
                      leaderboard.myPosition > leaderboard.players.length && (
                        <p className="card-note">
                          Você tá na posição #{leaderboard.myPosition} — vence
                          partidas pra subir pra tabela dos {leaderboard.players.length} melhores!
                        </p>
                      )}
                    <span className="field-label">
                      Patentes em ordem — da primeira até a maior
                    </span>
                    {(() => {
                      const myRank = rankOf(points);
                      const ladder = RANKS.flatMap((r) =>
                        r.divisions.map((d, divIdx) => ({
                          rankName: r.name,
                          color: r.color,
                          divIdx,
                          label: d.label ? `${r.name} ${d.label}` : r.name,
                          min: d.min,
                        })),
                      );
                      return (
                        <ol
                          className="rank-ladder"
                          aria-label={`Patentes em ordem, divisão por divisão. Você está em ${myRank.label}, com ${fmtPoints(points)} pontos.`}
                        >
                          {ladder.map((step, i) => {
                            const isCurrent = i === myRank.level;
                            const reached = points >= step.min;
                            const reward =
                              step.divIdx === 0
                                ? RANK_REWARDS[step.rankName]
                                : undefined;
                            const rewardUnlocked =
                              reached ||
                              VISUALS.some(
                                (v) =>
                                  v.unlockRank === step.rankName &&
                                  v.unlockWins !== null &&
                                  onlineWins >= v.unlockWins,
                              );
                            return (
                              <li
                                key={step.label}
                                className={`rank-ladder-row${isCurrent ? " current" : ""}${reached && !isCurrent ? " reached" : ""}${step.rankName === "Mestre" ? " has-banner-preview" : ""}`}
                                style={{
                                  borderColor: isCurrent
                                    ? step.color
                                    : `${step.color}55`,
                                }}
                                aria-current={isCurrent ? "true" : undefined}
                                aria-label={`${step.label}: ${fmtPoints(step.min)} pontos${isCurrent ? ` — você está aqui, com ${fmtPoints(points)} pontos` : reached ? " — já conquistada" : ` — faltam ${fmtPoints(step.min - points)} pontos`}${reward ? `. ${reward.title}. ${reward.desc} ${rewardUnlocked ? "Prêmio desbloqueado." : `Faltam ${fmtPoints(step.min - points)} pontos pra desbloquear.`}` : ""}`}
                              >
                                <RankEmblem
                                  name={step.rankName}
                                  className="md"
                                  pips={step.divIdx + 1}
                                />
                                <span className="rank-ladder-text">
                                  <b style={{ color: step.color }}>
                                    {step.label}
                                  </b>
                                  <small>
                                    {isCurrent
                                      ? `Você está aqui · ⭐ ${fmtPoints(points)} pontos`
                                      : reached
                                        ? "✓ Já conquistada"
                                        : `Faltam ${fmtPoints(step.min - points)} pontos`}
                                  </small>
                                  {reward && (
                                    <small
                                      className={`rank-reward${rewardUnlocked ? " active" : ""}`}
                                    >
                                      {reward.icon} {reward.title}
                                      {" — "}
                                      {rewardUnlocked
                                        ? "✓ desbloqueado"
                                        : `faltam ${fmtPoints(step.min - points)} pontos`}
                                      <span className="rank-reward-desc">
                                        {reward.desc}
                                      </span>
                                    </small>
                                  )}
                                </span>
                                {isCurrent && (
                                  <span className="rank-ladder-badge">
                                    VOCÊ
                                  </span>
                                )}
                                <span className="rank-ladder-points">
                                  ⭐ {fmtPoints(step.min)}
                                </span>
                                {step.rankName === "Mestre" && (
                                  /* prévia do prêmio, largura toda:
                                     o banner vermelho de fogo do
                                     Mestre, do jeito que ele fica
                                     no menu */
                                  <span className="rank-reward-banner">
                                    <RankBanner
                                      points={3500}
                                      name={playerName || "Bravo"}
                                      verified={myVerified}
                                      level={profileLevel(profileXp).level}
                                    />
                                  </span>
                                )}
                              </li>
                            );
                          })}
                        </ol>
                      );
                    })()}
                    <p className="card-note">
                      Todo mundo começa com 1.000 pontos. Só a Ranqueada
                      conta rank: depois da contagem de 10 segundos, tu
                      joga contra a IA no nível da tua patente, sem
                      precisar de internet na partida. O resultado
                      sincroniza pro Top Regional quando a conexão
                      voltar. Venceu ganha
                      pontos, perdeu perde — no
                      Bronze +100/−10, Prata +85/−15 e Ouro +70/−20
                      (sobe rápido, em poucas partidas); Platina
                      +45/−25, Diamante +30/−25 e Mestre +20/−25. A IA
                      vem no fácil no Bronze, na Prata e no Ouro, no normal
                      na Platina e no difícil no Diamante e no Mestre.
                      No fácil ele se movimenta mal —
                      anda devagar e é previsível — mas o tiro
                      dele dá dano de verdade e mata quem ficar
                      parado no aberto, então se movimenta e usa
                      a cobertura. Treino contra
                      o robô e X1 Local não contam. Toda patente tem seu banner — Bronze,
                      Prata, Ouro, Platina, Diamante e Mestre, cada um
                      na cor e no estilo dela, aparecendo no menu, no
                      Top Regional e na tela final: o de Diamante tem
                      gema lapidada grande brilhando, com gelo e
                      cristal azul, e o de Mestre é o banner
                      vermelho de fogo, com coroa dourada.
                      Prêmios de patente: no Prata tu libera o
                      Panda, no Ouro a Raposa Brava e na Platina o
                      Robô Neon, tudo em Personagens; no Diamante tu libera o
                      Ninja Yoru em Personagens e tua arma fica
                      azul brilhante na partida, e no Mestre teu
                      personagem fica bem dourado e brilhando forte,
                      com halo dourado ao redor, coroa e arma
                      dourada, e tu também ganha o banner vermelho
                      de fogo do Mestre — o prêmio vale enquanto tu estiver na
                      patente ou acima, e o adversário vê ele na
                      partida. O top global mostra jogador de verdade de
                      qualquer patente, na ordem dos melhores ranks —
                      mais pontos na frente (sem bots). 🛡️ Proteção
                      anti-hacker ativa: o servidor valida os pontos
                      (só sobe o ganho de uma partida por vez, sem
                      salto inventado), confere a partida (posição,
                      velocidade, vida e dano dentro do que o jogo
                      permite), bloqueia nome de perfil sem entrar
                      nele e selo de verificado falso — patente
                      aqui é só jogando.
                    </p>
                  </section>
                )}

                {menuView === "profile" && viewedProfile && (
                  <section
                    className="card profile profile-screen"
                    aria-label={`Perfil de ${viewedProfile.name}`}
                  >
                    {(() => {
                      // sem XP do outro: só o Nv. público
                      const lvl = {
                        level: viewedProfile.level,
                        into: 0,
                        need: 100,
                        toNext: 0,
                      };
                      return (
                        <>
                          {/* cartão de jogador: moldura na cor
                              da patente, selo de verificado,
                              brasão de nível e arte diagonal;
                              sem a skin do outro jogador, o
                              avatar leva o emblema da patente */}
                          <ProfileBanner
                            name={viewedProfile.name}
                            points={viewedProfile.points}
                            verified={viewedProfile.verified}
                            level={lvl.level}
                            xpInto={lvl.into}
                            xpNeed={lvl.need}
                            country={`${countryFlag(viewedProfile.country)} ${countryName(viewedProfile.country)}`}
                            showXp={false}
                          />
                          <ProfileProgress
                            points={viewedProfile.points}
                            level={lvl.level}
                            xpInto={lvl.into}
                            xpNeed={lvl.need}
                            xpToNext={lvl.toNext}
                            showXp={false}
                          />
                          <div className="player-id-panel profile-id-panel">
                            <span className="field-label">
                              ID DO JOGADOR
                            </span>
                            <div className="player-id-row">
                              <b className="player-id-value">
                                {viewedProfile.playerId ?? "—"}
                              </b>
                              <button
                                type="button"
                                className="ghost player-id-copy"
                                disabled={!viewedProfile.playerId}
                                aria-label={
                                  viewedProfile.playerId
                                    ? `Copiar o ID de ${viewedProfile.name}: ${viewedProfile.playerId}`
                                    : `ID de ${viewedProfile.name}`
                                }
                                onClick={() =>
                                  void copyPlayerId(viewedProfile.playerId)
                                }
                              >
                                <LobbyIcon
                                  name={
                                    copiedPlayerId ===
                                      viewedProfile.playerId &&
                                    viewedProfile.playerId
                                      ? "check"
                                      : "copiar"
                                  }
                                />
                                {copiedPlayerId ===
                                  viewedProfile.playerId &&
                                viewedProfile.playerId
                                  ? "COPIADO"
                                  : "COPIAR"}
                              </button>
                            </div>
                            {friendsMsg && (
                              <p className="card-note" aria-live="polite">
                                {friendsMsg}
                              </p>
                            )}
                          </div>
                          {viewedProfile.position !== null && (
                            <p className="card-note profile-position">
                              Posição #{viewedProfile.position} no Top
                              Regional
                            </p>
                          )}
                          <span className="field-label profile-stats-label">
                            <LobbyIcon name="globo" />
                            ESTATÍSTICAS · RANQUEADA
                          </span>
                          <ProfileRecord
                            wins={viewedProfile.wins}
                            losses={viewedProfile.losses}
                            whose={viewedProfile.name}
                          />
                          <p className="card-note profile-stats-note">
                            Apenas partidas da Ranqueada entram nas
                            estatísticas.
                          </p>
                          <button
                            type="button"
                            className="ghost wide profile-back-ranking"
                            onClick={() => {
                              unlockAudio();
                              setMenuView(viewedProfile.returnTo);
                              setViewedProfile(null);
                            }}
                          >
                            {viewedProfile.returnTo === "friends"
                              ? "Voltar pros Amigos"
                              : "Voltar pro Top Regional"}
                          </button>
                        </>
                      );
                    })()}
                  </section>
                )}

                {menuView === "profile" && !viewedProfile && (
                  <section
                    className="card profile profile-screen"
                    aria-label="Teu perfil"
                  >
                    {(() => {
                      const lvl = profileLevel(profileXp);
                      return (
                        <>
                          {/* cartão de jogador com a skin
                              equipada no avatar emoldurado */}
                          <ProfileBanner
                            name={playerName || "Bravo"}
                            points={points}
                            verified={myVerified}
                            level={lvl.level}
                            xpInto={lvl.into}
                            xpNeed={lvl.need}
                            avatarId={equippedId}
                            country={`${countryFlag(country)} ${countryName(country)}`}
                          />
                          <ProfileProgress
                            points={points}
                            level={lvl.level}
                            xpInto={lvl.into}
                            xpNeed={lvl.need}
                            xpToNext={lvl.toNext}
                          />
                          <div className="player-id-panel profile-id-panel">
                            <span className="field-label">MEU ID</span>
                            <div className="player-id-row">
                              <b className="player-id-value">
                                {myPlayerId ?? "—"}
                              </b>
                              <button
                                type="button"
                                className="ghost player-id-copy"
                                disabled={!myPlayerId}
                                aria-label={
                                  myPlayerId
                                    ? `Copiar meu ID ${myPlayerId}`
                                    : "Copiar meu ID"
                                }
                                onClick={() => void copyPlayerId()}
                              >
                                <LobbyIcon
                                  name={copiedPlayerId === myPlayerId && myPlayerId ? "check" : "copiar"}
                                />
                                {copiedPlayerId === myPlayerId && myPlayerId ? "COPIADO" : "COPIAR"}
                              </button>
                              <button
                                type="button"
                                className="ghost player-id-friends"
                                aria-label="Abrir Amigos pra adicionar pelo ID"
                                onClick={() => {
                                  unlockAudio();
                                  setMenuView("friends");
                                }}
                              >
                                <LobbyIcon name="dois" />
                                AMIGOS
                              </button>
                            </div>
                            {copiedPlayerId === myPlayerId && friendsMsg && (
                              <p className="card-note" aria-live="polite">
                                {friendsMsg}
                              </p>
                            )}
                          </div>
                          <span className="field-label profile-stats-label">
                            <LobbyIcon name="globo" />
                            ESTATÍSTICAS · RANQUEADA
                          </span>
                          <ProfileRecord
                            wins={onlineWins}
                            losses={onlineLosses}
                            whose="Você"
                          />
                          <p className="card-note profile-stats-note">
                            Apenas partidas da Ranqueada entram nas
                            estatísticas.
                          </p>

                          <div className="profile-country-panel">
                            <label
                              className="field-label"
                              htmlFor="profile-country"
                            >
                              PAÍS
                            </label>
                            <select
                              id="profile-country"
                              className="profile-country-select"
                              aria-label={`País do perfil: ${countryName(country)}. Toca pra trocar.`}
                              value={country}
                              onChange={(e) => {
                                unlockAudio();
                                pickCountry(e.target.value);
                              }}
                            >
                              {COUNTRIES.map(([code, name]) => (
                                <option key={code} value={code}>
                                  {countryFlag(code)} {name}
                                </option>
                              ))}
                            </select>
                            {rankError && (
                              <p role="alert" className="menu-error">
                                {rankError}
                              </p>
                            )}
                            <button
                              type="button"
                              className="ghost wide profile-refresh"
                              disabled={rankBusy}
                              onClick={() => {
                                unlockAudio();
                                void refreshLeaderboard();
                              }}
                            >
                              <LobbyIcon name="atualizar" />
                              {rankBusy
                                ? "ATUALIZANDO…"
                                : "ATUALIZAR PERFIL"}
                            </button>
                          </div>
                          {!hasProfile && (
                            <>
                              <p className="card-note profile-login-note">
                                Tu ainda não abriu um perfil neste celular:
                                entra com teu nome e senha pra patente,
                                vitórias e derrotas ficarem salvas aqui.
                              </p>
                              <button
                                type="button"
                                className="big profile-login"
                                onClick={switchProfiles}
                              >
                                Entrar / Criar Conta
                              </button>
                            </>
                          )}
                        </>
                      );
                    })()}
                  </section>
                )}

                {/* Ajustes é só Configurações (v200): este
                    painel mora só na tela de Ajustes, não
                    mais embaixo das telas de modo (arma,
                    dificuldade e sala abrem pelo JOGAR) */}
                {menuView === "settings" && (
                  <section
                    className="card settings settings-screen"
                    aria-label="Configurações do jogo"
                  >
                    <h2 className="settings-heading">
                      <LobbyIcon name="engrenagem" />
                      CONFIGURAÇÕES
                    </h2>
                    <div className="settings-group">
                      <span className="field-label">BOTÕES NA TELA</span>
                      <button
                        type="button"
                        className="big settings-edit"
                        onClick={() => {
                          unlockAudio();
                          setEditingControls(true);
                        }}
                      >
                        <LobbyIcon name="controle" />
                        EDITAR BOTÕES
                      </button>
                      <p className="card-note settings-hint">
                        Posição, tamanho e transparência dos controles.
                      </p>
                    </div>
                    <div className="settings-group">
                      <span className="field-label">GRÁFICOS</span>
                      <div
                        className="seg settings-seg"
                        role="group"
                        aria-label="Gráficos"
                      >
                        {(
                          [
                            ["baixo", "BAIXO"],
                            ["alto", "ALTO"],
                          ] as [GraphicsMode, string][]
                        ).map(([value, label]) => (
                          <button
                            key={value}
                            type="button"
                            className={graphics === value ? "on" : ""}
                            aria-pressed={graphics === value}
                            onClick={() => {
                              unlockAudio();
                              pickGraphics(value);
                            }}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                      <p className="card-note settings-hint">
                        Alto ativa luz, sombras e efeitos de tiro.
                      </p>
                    </div>
                    <div className="settings-group">
                      <span className="field-label">FLUIDEZ (FPS)</span>
                      <div
                        className="seg settings-seg"
                        role="group"
                        aria-label="Fluidez do jogo em FPS"
                      >
                        {([60, 90, 120] as FpsCap[]).map((fps) => (
                          <button
                            key={fps}
                            type="button"
                            className={fpsCap === fps ? "on" : ""}
                            aria-pressed={fpsCap === fps}
                            onClick={() => {
                              unlockAudio();
                              pickFps(fps);
                            }}
                          >
                            {fps} FPS
                          </button>
                        ))}
                      </div>
                      <p className="card-note settings-hint">
                        Reduza para 90 ou 60 se aquecer ou travar.
                      </p>
                    </div>
                    <div className="settings-group">
                      <span className="field-label">CONTADOR DE FPS</span>
                      <div
                        className="seg settings-seg"
                        role="group"
                        aria-label="Contador de FPS na partida"
                      >
                        <button
                          type="button"
                          className={showFps ? "on" : ""}
                          aria-pressed={showFps}
                          onClick={() => {
                            unlockAudio();
                            pickShowFps(true);
                          }}
                        >
                          ATIVADA
                        </button>
                        <button
                          type="button"
                          className={!showFps ? "on" : ""}
                          aria-pressed={!showFps}
                          onClick={() => {
                            unlockAudio();
                            pickShowFps(false);
                          }}
                        >
                          DESATIVADA
                        </button>
                      </div>
                      <p className="card-note settings-hint">
                        Mostra o FPS no topo durante a partida.
                      </p>
                    </div>
                    <div className="settings-group">
                      <span className="field-label">MÚSICA</span>
                      <div
                        className="seg settings-seg"
                        role="group"
                        aria-label="Música do jogo"
                      >
                        <button
                          type="button"
                          className={musicOn ? "on" : ""}
                          aria-pressed={musicOn}
                          onClick={() => {
                            pickMusic(true);
                            startMenuMusicFromTap();
                            unlockAudio();
                          }}
                        >
                          <LobbyIcon name="musica" />
                          ATIVADA
                        </button>
                        <button
                          type="button"
                          className={!musicOn ? "on" : ""}
                          aria-pressed={!musicOn}
                          onClick={() => {
                            unlockAudio();
                            pickMusic(false);
                          }}
                        >
                          DESATIVADA
                        </button>
                      </div>
                      <p className="card-note settings-hint">
                        Toca no menu e na partida sem cobrir os tiros.
                      </p>
                    </div>
                    {/* Trocar de conta mora aqui dentro dos
                        Ajustes: abre a tela de Entrar/Criar
                        Conta sem apagar perfil, HUD nem
                        ajustes de ninguém */}
                    <div className="settings-group settings-account">
                      <span className="field-label">CONTA</span>
                      <button
                        type="button"
                        className="ghost wide settings-switch"
                        aria-label="Trocar de conta ou criar outra conta neste celular"
                        onClick={switchProfiles}
                      >
                        <LobbyIcon name="trocar" />
                        TROCAR DE CONTA
                      </button>
                      <p className="card-note settings-hint">
                        Seu progresso e HUD continuam salvos.
                      </p>
                    </div>
                  </section>
                )}
              </div>
            </>
          )}
        </div>
      )}

      {screen === "online" && phase === "waiting" && room && (
        <div className="overlay room-created-overlay">
          <section className="room-created-card" aria-label="Sala criada, esperando o rival">
            <h1 className="game-title room-created-title">
              SALA <span className="a">CRIADA!</span>
            </h1>
            <div
              className="room-code"
              aria-label={`Código da sala: ${room.code.split("").join(" ")}. Toca pra copiar.`}
              onClick={() => void copyCode()}
            >
              {room.code}
            </div>
            <button
              type="button"
              className="big room-copy"
              onClick={() => void copyCode()}
            >
              <LobbyIcon name={copied ? "check" : "copiar"} />
              {copied ? "CÓDIGO COPIADO!" : "COPIAR CÓDIGO"}
            </button>
            {copyFailed ? (
              <p className="room-copy-failed" role="alert">
                Não consegui copiar sozinho. Segura o dedo em cima do código
                e toca em “Copiar” — ou só fala as 4 letras pro seu amigo!
              </p>
            ) : null}
            <p className="room-waiting" aria-live="polite">
              <span className="room-waiting-dot" aria-hidden="true" />
              Esperando o rival entrar…
            </p>
            <div className="room-created-actions">
              <button
                type="button"
                className="ghost room-fullscreen"
                aria-label={fsActive ? "Sair da tela cheia" : "Tela cheia"}
                aria-pressed={fsActive}
                onClick={() => void toggleFullscreen()}
              >
                <LobbyIcon name="expandir" />
                {fsActive ? "SAIR DA TELA CHEIA" : "TELA CHEIA"}
              </button>
              <button
                type="button"
                className="ghost room-cancel"
                onClick={() => void leaveRoom()}
              >
                <LobbyIcon name="fechar" />
                CANCELAR SALA
              </button>
            </div>
          </section>
        </div>
      )}

      {screen === "online" && phase !== "waiting" && (
        <>
          {rankedExitWarning}
          {!showEnd && (
            <>
          <button
            type="button"
            className="match-pause-btn"
            aria-label="Abrir menu da partida"
            aria-haspopup="dialog"
            aria-expanded={pauseOpen}
            onClick={() => {
              unlockAudio();
              setEmojiOpen(false);
              setConfirmExit(false);
              setPauseOpen(true);
            }}
          >
            <span className="match-pause-icon" aria-hidden="true">
              <i />
              <i />
            </span>
          </button>
          <button
            type="button"
            className={`match-fs-btn${fsActive ? " active" : ""}`}
            aria-label={fsActive ? "Sair da tela cheia" : "Tela cheia"}
            aria-pressed={fsActive}
            onClick={() => void toggleFullscreen()}
          >
            {fsActive ? "⤡" : "⛶"}
          </button>
          {room && (
            <button
              type="button"
              aria-label={`Copiar código da sala ${room.code}`}
              onClick={() => void copyCode()}
              style={{
                position: "absolute",
                top: "max(8px, env(safe-area-inset-top))",
                right: 8,
                zIndex: 6,
                background: "rgba(6,9,20,.6)",
                border: "1.5px solid rgba(165,180,252,.4)",
                color: "#c7d2fe",
                borderRadius: 999,
                padding: "6px 12px",
                fontWeight: 800,
                fontSize: 13,
                cursor: "pointer",
              }}
            >
              {room.code} {copied ? "✅" : oppOnline ? "🟢" : "🔴"}
            </button>
          )}
          {pingChip}
            </>
          )}
          {/* emojis da partida online (ver emojiControls) */}
          {!showEnd && !oppLeft && emojiControls}
          {(connLost || (!oppOnline && !oppLeft && phase !== "matchEnd")) && (
            <div
              role="status"
              style={{
                position: "absolute",
                top: 76,
                left: "50%",
                transform: "translateX(-50%)",
                zIndex: 6,
                background: "rgba(69,10,10,.85)",
                border: "1.5px solid #f87171",
                color: "#fecaca",
                borderRadius: 999,
                padding: "8px 16px",
                fontWeight: 800,
                fontSize: 14,
                whiteSpace: "nowrap",
              }}
            >
              {connLost
                ? "📡 Sem conexão… tentando voltar"
                : "📡 Rival desconectou… esperando ele voltar"}
            </div>
          )}
        </>
      )}

      {screen === "online" && oppLeft && phase !== "waiting" && !showEnd && (
        <div className="overlay">
          <h1 className="game-title">O RIVAL <span className="b">SAIU</span></h1>
          <p className="sub">
            {room?.matched
              ? "O rival abandonou a partida ranqueada. Você não perde ponto nenhum — volta pro menu e busca outra partida!"
              : `Seu amigo saiu da sala ${room?.code}. Cria outra sala e manda o código novo pra ele, ou treina contra o robô enquanto isso.`}
          </p>
          <button type="button" className="big" onClick={() => void leaveRoom()}>
            Voltar ao menu
          </button>
        </div>
      )}

      {screen === "online" && showEnd && (
        <div className="overlay end-overlay">
          {(scores.me !== scores.opp ? scores.me > scores.opp : winnerMe) && (
            <Confetti />
          )}
          <EndResult
            won={
              scores.me !== scores.opp ? scores.me > scores.opp : winnerMe === true
            }
          />
          <p className="sub end-score">
            {myVerified && <VerifiedBadge />}{" "}
            {(playerName || "você").toUpperCase()} {scores.me} × {scores.opp}{" "}
            {oppVerified && <VerifiedBadge />}{" "}
            {(oppName ?? "rival").toUpperCase()}
          </p>
          {oppLeft && <p className="end-note">O RIVAL SAIU DA SALA</p>}
          {/* tela final: banner VITÓRIA!/DERROTA! + placar — na
              ranqueada entra também o cartão de pontos */}
          {room?.matched && pointsResult && (
            <PointsResult
              key={pointsResult.seq}
              delta={pointsResult.delta}
              total={pointsResult.total}
              name={playerName || undefined}
              verified={myVerified}
              xpGain={pointsResult.xpGain}
              xpTotal={pointsResult.xpTotal}
              winsTotal={onlineWins}
            />
          )}
          <EndActions
            won={
              scores.me !== scores.opp ? scores.me > scores.opp : winnerMe === true
            }
            onRematch={() => void rematchOnline()}
            onMenu={() => void leaveRoom()}
            note={
              room?.matched
                ? "A revanche inicia uma nova partida ranqueada"
                : "A revanche cria uma nova sala: manda o código novo pro amigo"
            }
          />
        </div>
      )}

      {screen === "bot" && (
        <>
          {rankedExitWarning}
          {!botEnd && (
            <>
          <button
            type="button"
            className="match-pause-btn"
            aria-label="Abrir menu da partida"
            aria-haspopup="dialog"
            aria-expanded={pauseOpen}
            onClick={() => {
              unlockAudio();
              setEmojiOpen(false);
              setConfirmExit(false);
              setPauseOpen(true);
            }}
          >
            <span className="match-pause-icon" aria-hidden="true">
              <i />
              <i />
            </span>
          </button>
          <button
            type="button"
            className={`match-fs-btn${fsActive ? " active" : ""}`}
            aria-label={fsActive ? "Sair da tela cheia" : "Tela cheia"}
            aria-pressed={fsActive}
            onClick={() => void toggleFullscreen()}
          >
            {fsActive ? "⤡" : "⛶"}
          </button>
            </>
          )}
          {/* busca online que caiu contra o Bot também é partida
              online: botão de emojis igual, e o Bot responde */}
          {botRanked && !botEnd && emojiControls}
          {/* contra o Bot é 100% local: ping fixo em 0ms */}
          {!botEnd && localPingChip}
          {botEnd && (
            <div className="overlay end-overlay">
              {botEnd.me > botEnd.opp && <Confetti />}
              {/* Duo também: vitória/derrota pelo duo do jogador.
                  O título sai do placar final: perdeu, DERROTA!;
                  ganhou, VITÓRIA! — sem depender de nome nem de
                  quem caiu por último */}
              <EndResult won={botEnd.me > botEnd.opp} />
              <p className="sub end-score">
                {botEnd.duo ? (
                  <>
                    TEU DUO {botEnd.me} × {botEnd.opp} DUO RIVAL
                  </>
                ) : (
                  <>
                    {myVerified && <VerifiedBadge />}{" "}
                    {(playerName || "você").toUpperCase()} {botEnd.me} ×{" "}
                    {botEnd.opp} {botEnd.name.toUpperCase()}
                  </>
                )}
              </p>
              {/* tela final: banner VITÓRIA!/DERROTA! + placar — na
                  ranqueada entra também o cartão de pontos */}
              {botEnd.ranked && pointsResult && (
                <PointsResult
                  key={pointsResult.seq}
                  delta={pointsResult.delta}
                  total={pointsResult.total}
                  name={playerName || undefined}
                  verified={myVerified}
                  xpGain={pointsResult.xpGain}
                  xpTotal={pointsResult.xpTotal}
                  winsTotal={onlineWins}
                />
              )}
              <EndActions
                won={botEnd.me > botEnd.opp}
                onRematch={rematchBot}
                onMenu={backToMenu}
                note={
                  botEnd.ranked
                    ? "A revanche inicia uma nova partida ranqueada"
                    : undefined
                }
              />
            </div>
          )}
        </>
      )}

      {screen === "local" && (
        <>
          {!localEnd && (
            <>
          {/* pausa/tela cheia na lateral do meio: as pontas são dos dois jogadores */}
          <button
            type="button"
            className="match-pause-btn local-side"
            aria-label="Abrir menu da partida"
            aria-haspopup="dialog"
            aria-expanded={pauseOpen}
            onClick={() => {
              unlockAudio();
              setEmojiOpen(false);
              setConfirmExit(false);
              setPauseOpen(true);
            }}
          >
            <span className="match-pause-icon" aria-hidden="true">
              <i />
              <i />
            </span>
          </button>
          <button
            type="button"
            className={`match-fs-btn local-side${fsActive ? " active" : ""}`}
            aria-label={fsActive ? "Sair da tela cheia" : "Tela cheia"}
            aria-pressed={fsActive}
            onClick={() => void toggleFullscreen()}
          >
            {fsActive ? "⤡" : "⛶"}
          </button>
            </>
          )}
          {localEnd && (
            <div className="overlay end-overlay">
              {localEnd.me > localEnd.opp && <Confetti />}
              {/* X1 Local: VITÓRIA!/DERROTA! do ponto de vista do
                  jogador de baixo (azul); quem venceu fica claro
                  na linha do placar, com os dois nomes */}
              <EndResult won={localEnd.me > localEnd.opp} />
              <p className="sub end-score">
                🔵 {myVerified && <VerifiedBadge />}{" "}
                {(playerName || "azul").toUpperCase()} {localEnd.me} ×{" "}
                {localEnd.opp} 🔴 VERMELHO
              </p>
              <EndActions
                won={localEnd.me > localEnd.opp}
                onRematch={localRematch}
                onMenu={backToMenu}
              />
            </div>
          )}
        </>
      )}

    </div>
  );
}

// Chave do perfil, nome e pontos em cache vivem só nesta abertura;
// perfil, patente, ranking, salas e ajustes ficam no banco do
// espaço, no servidor do jogo. A tela de carregamento só
// espera as músicas começarem a baixar.
export function App() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    // músicas do menu e da partida já baixando na tela de
    // carregamento: a do menu começa audível na hora que ele
    // aparecer, e a da partida já tá no aparelho quando a
    // Ranqueada BR cair na partida sozinha depois da busca
    preloadMenuMusic();
    preloadMatchMusic();
    // URLs das músicas no servidor do jogo (fora do pacote de
    // publicação): pede na abertura e segue tentando por um
    // tempo — na primeira vez a semeadura pode demorar um
    // pouco; quando chegam, setMusicUrls carrega e toca.
    let cancelled = false;
    let tries = 0;
    const loadMusicUrls = async () => {
      tries += 1;
      try {
        const urls = await api.getMusicUrls({});
        if (cancelled) return;
        setMusicUrls(urls.menuUrl, urls.matchUrl);
        preloadMenuMusic();
        preloadMatchMusic();
        if (urls.menuUrl && urls.matchUrl) return;
        if (tries === 1) void api.seedMusicTracks({}).catch(() => {});
      } catch {
        // sem conexão agora: tenta de novo abaixo
      }
      if (!cancelled && tries < 30) {
        window.setTimeout(() => void loadMusicUrls(), 3000);
      }
    };
    void loadMusicUrls();
    setReady(true);
    return () => {
      cancelled = true;
    };
  }, []);
  if (!ready) {
    return (
      <div className="boot-loading" role="status" aria-label="Carregando o jogo">
        <div className="boot-loading-title">RUSH STRIKE</div>
        <div className="boot-loading-bar" aria-hidden="true">
          <span />
        </div>
        <p>Carregando…</p>
      </div>
    );
  }
  return <BravoGame />;
}
