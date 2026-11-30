#MAPUC

A janela de mapa escala por padrão para 760x760. Usando um argumento `--puc-map-size` no componente para mudar o tamanho
```html
<puc-map style="--puc-map-size: 600px"></puc-map>
```

## Localização em tempo real

Clique no botão de alvo abaixo dos controles de zoom e autorize a localização no
navegador. O ponto azul acompanha a posição e o círculo indica a precisão estimada.
Arrastar o mapa mantém a atualização do ponto; clicar no alvo centraliza novamente.
Com o acompanhamento centralizado, outro clique desativa a localização.

O mapa cobre apenas a PUC-Rio: posições fora dos limites geram um aviso e não são
desenhadas dentro do campus. A localização não é solicitada ao carregar a página,
nem armazenada ou enviada a um servidor pelo componente. O acompanhamento termina
ao desligar o controle ou remover o componente.

Use HTTPS em produção ou localhost no desenvolvimento. Em um iframe de outra
origem, o site que incorpora o mapa precisa permitir geolocalização com
`allow="geolocation"` e uma política de permissões compatível. A disponibilidade
e a precisão dependem do dispositivo, do navegador e das permissões concedidas.

## Rotas a pé

Abra um lugar pelo pin ou pela busca e escolha uma das duas ações:

- **Começar rota a partir do local atual:** solicita a localização e recalcula o
  caminho quando houver deslocamento de pelo menos 10 metros. A rota usa o mesmo
  acompanhamento do botão de localização, sem abrir outro pedido de GPS. Se esse
  acompanhamento já está ativo, aproveita a última posição exibida no mapa,
  inclusive quando o dispositivo permanece parado sem emitir novas posições.
  Caso contrário, ativa o controle e aguarda a autorização e a localização; a espera inicial
  libera o botão e mostra uma mensagem após 16 segundos. **Encerrar rota**
  remove o trajeto e mantém a localização ativa, mesmo se ela foi ativada pela
  rota. Use o botão de localização para desligar o acompanhamento.
- **Começar rota a partir de um lugar:** abre a busca de origem, mantendo o lugar
  do card como destino. Selecionar um resultado desenha o trajeto.

A busca consulta os lugares cadastrados em `public/pins.geojson`. O cálculo roda
no navegador com a rede de caminhos do OpenStreetMap em `src/routing/network.json`,
sem enviar as coordenadas para um serviço de rotas. A rede está sob a licença
[ODbL](https://www.openstreetmap.org/copyright); a origem, os limites e a data de
extração estão no próprio JSON. Para atualizá-la:

```sh
python3 scripts/update-walking-network.py
node --test tests/routing.test.ts
npm run build
```

Os testes exigem Node 22.18+ ou 24+. O script também aceita um arquivo XML da API
OSM como argumento. Ele mantém apenas segmentos permitidos para pedestres e
conectados pelos mesmos nós, incluindo escadas quando presentes. Não cria atalhos
entre caminhos desconectados. As restrições explícitas de acesso são filtradas;
horários de portões e mudanças no campus precisam de validação local.

O traço contínuo representa o caminho mapeado. Os trechos pontilhados ligam
aproximadamente os pins/GPS ao caminho, até 70 metros, e não representam entradas
validadas. A distância e o tempo estimado (75 m/min) cobrem só o traço contínuo.
Entradas, andares e trajetos internos não são calculados. Não há orientação curva
a curva nem garantia de acessibilidade. Localização fora da área, precisão pior
que 80 metros, falta de conexão e permissão negada mostram mensagens próprias.

### Regressão de localização ativa

Com o Vite rodando, abra `/tests/location-regression.html`. Essa página usa GPS
simulado e não consulta a localização real: entrega uma posição com dois minutos
de idade ao primeiro pedido e deixa qualquer pedido adicional sem resposta.

1. Ative o alvo de localização; abra um lugar e inicie a rota do local atual.
   A rota deve aparecer e o contador deve continuar em `Pedidos: 1; ativos: 1`.
2. Clique em **Simular deslocamento**: a distância deve mudar. Encerre a rota:
   o GPS previamente ativado deve permanecer ativo.
3. Recarregue a página e inicie uma rota sem ativar o alvo antes: deve haver
   somente um pedido. Encerre a rota: o contador deve continuar em `ativos: 1`.
   Simule outro deslocamento: o ponto de localização deve se mover sem recriar a rota.
