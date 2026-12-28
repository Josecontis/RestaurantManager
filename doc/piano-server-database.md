# RestaurantManager: server, database, tavoli e area admin

Data: 22/10/2026, aggiornato il 28/12/2026 · Stato: fasi 1, 3-6 e 8-19 fatte e provate in locale; fasi 2 e 7 (account e messa online) da fare insieme

## Contesto

Prima di questo lavoro RestaurantManager era solo l'interfaccia grafica (React): piatti scritti a mano nel codice e ordini che sparivano chiudendo la pagina.
**Obiettivo**: progetto personale di prova che riproduce un ristorante vero (non destinato alla vendita). Clienti al tavolo **senza account**, un'**area admin con login** che mostra gli ordini e il tavolo da cui arrivano, scelta del tipo di ordine (sul posto, ritiro, consegna), grafica per PC, smartphone e tablet.
**Vincoli**: costo zero; l'app resta su GitHub Pages e si collega a un server e a un database gratuiti.

## Architettura

```mermaid
graph LR
  T["Tablet, PC o smartphone<br/>senza login"] -->|apre la pagina| GP["GitHub Pages<br/>app React"]
  A["Admin<br/>con login"] -->|apre la pagina| GP
  GP -->|menu, ordini, area admin| R["Render<br/>server Express<br/>cartella server/"]
  R -->|legge e salva i dati| N[("Neon<br/>database Postgres")]
  GH["Repository GitHub<br/>branch main"] -->|GitHub Actions: costruisce e pubblica| GP
  GH -->|aggiornamento automatico della cartella server/| R
  GP -->|indirizzi suggeriti mentre si scrive| PH["Photon<br/>indirizzi OpenStreetMap"]
  GP -->|mappa delle consegne| OSM["OpenStreetMap<br/>immagini della mappa"]
```

- **GitHub Pages** ospita solo file statici: l'app si apre subito, i dati arrivano dal server su Render (`.github/workflows/deploy.yml`).
- **Render gratuito** spegne il server dopo 15 minuti senza visite e ci mette circa un minuto a ripartire: in quel minuto l'app mostra "Il server si sta avviando" (`src/Pages/Home/Home.js:31-45`).
- **Neon** (Postgres gratuito, senza scadenza, 1 GB) conserva i dati, perché Render cancella i file del server a ogni spegnimento. Dal 24/10/2026 conserva anche logo e foto delle pizze.
- **Photon** e **OpenStreetMap** (gratuiti, senza account) danno i suggerimenti degli indirizzi e le immagini della mappa: il browser li chiama direttamente, senza passare dal server.
- App e server hanno indirizzi diversi: il server accetta chiamate solo dai siti elencati in `ALLOWED_ORIGINS` (regola **CORS**, `server/index.js:83`) e il login admin usa un **token** inviato a ogni richiesta invece del cookie.
- Il server crea da solo le tabelle mancanti e carica il menu iniziale se il database è vuoto (`server/db.js:32-41`): su Neon non serve lanciare niente a mano.

## Come il tablet conosce il suo tavolo

Con il server online l'indirizzo IP non distingue i tablet (dallo stesso Wi-Fi escono tutti con l'IP del router). Al suo posto ogni tablet viene **registrato una volta** dall'admin, dal tablet stesso.

```mermaid
sequenceDiagram
  actor A as Admin sul tablet
  participant P as App React
  participant S as Server Express
  participant D as Database Neon
  A->>P: login admin, scheda "Tablet", tavolo 5, "Registra questo dispositivo"
  P->>S: POST /api/admin/tablets con tavolo 5
  S->>D: salva il tablet con il tavolo 5 e l'impronta del codice
  S-->>P: codice segreto del tablet
  P->>P: salva codice e tavolo nella memoria del browser
  A->>P: "Esci", il tablet resta pronto per i clienti
```

- Nel database c'è solo l'"impronta" del codice (hash), non il codice (`server/index.js:795-807`).
- Su un dispositivo **non registrato** chi sceglie "Mangia sul posto" scrive il numero del tavolo a mano (`src/Components/Orders/Orders.js`). È la richiesta iniziale ("inserire il numero tavolo, o in automatico"): il piano precedente prevedeva di rifiutare questi ordini, ma così si può provare tutto anche dal PC.
- Se l'admin rimuove un tablet, al suo ordine successivo il server risponde "non più registrato", l'app dimentica il codice e chiede il tavolo a mano (`src/api.js:199-202`).
- Se si cancellano i dati del browser del tablet, va registrato di nuovo.

## Come funziona un ordine e cosa vede l'admin

```mermaid
sequenceDiagram
  actor C as Cliente
  participant P as App React
  participant S as Server Express
  participant D as Database Neon
  actor A as Admin
  C->>P: sceglie il tipo di ordine e le pizze
  C->>P: compila tavolo o nome, telefono, indirizzo e "Conferma ordine"
  P->>S: POST /api/orders con tipo, piatti, dati e codice del tablet
  S->>D: controlla i dati, legge i prezzi, salva ordine e righe
  S-->>P: numero ordine e totale
  P-->>C: "Ordine n. 12 inviato"
  A->>S: scheda "Ordini" dell'area admin, aggiornata ogni 30 secondi
  S->>D: legge 100 ordini: prima quelli da completare, i più urgenti in alto
  S-->>A: tavolo o cliente, tipo, ora, stato, piatti e totale
```

| Tipo di ordine | Dati richiesti al cliente |
|---|---|
| Mangia sul posto | niente se il tablet è registrato, altrimenti il numero del tavolo |
| Ritira | nome, telefono italiano e orario di ritiro scelto da un elenco |
| Consegna | nome, telefono italiano, indirizzo scelto tra i suggerimenti (più il numero civico se il suggerimento non lo ha) e orario di consegna scelto da un elenco; l'indirizzo deve stare nella zona e l'ordine superare il minimo |

- Il numero del tavolo esiste solo per "Mangia sul posto": per ritiro e consegna il server lo ignora e salva l'orario.

## Orari di ritiro e consegna

| Regola | Valore (24/10/2026) | Chi la cambia |
|---|---|---|
| Fasce orarie | ogni 15 minuti, solo per oggi, ora italiana, tra la prima e l'ultima fascia del giorno della settimana; di base 19:00-23:00 tutti i giorni | admin, scheda "Locale" (prima "Orari") |
| Giorno di chiusura della settimana | nessuna fascia prenotabile | admin, scheda "Locale" |
| Date di chiusura (ferie, festivi), dal 03/11/2026 | nessuna fascia prenotabile; il cliente legge "Oggi siamo chiusi" con il motivo | admin, scheda "Locale" |
| Preavviso minimo | la prima fascia proposta è almeno 30 minuti dopo l'ora attuale; dal 03/11/2026 da 0 a 240 minuti | admin, scheda "Cucina" (prima fisso nel codice) |
| Cucina | pizze all'ora, di base 24: un quarto per fascia (6) contando ritiri e consegne, e in tutta l'ora contando anche il tavolo | admin, scheda "Cucina" (prima "Orari" > "Cucina e limiti") |
| Driver | tante consegne per fascia quanti sono i driver in servizio | admin, scheda "Driver" |

```mermaid
sequenceDiagram
  actor C as Cliente
  participant P as App React
  participant S as Server Express
  participant D as Database Neon
  C->>P: sceglie "Ritira" o "Consegna" e aggiunge 2 pizze
  P->>S: GET /api/slots con tipo e numero di pizze
  S->>D: per ogni fascia conta pizze e consegne già prenotate
  S-->>P: solo le fasce che hanno ancora posto
  C->>P: sceglie le 21:30 e conferma
  P->>S: POST /api/orders con orario 21:30
  S->>D: blocca le prenotazioni, ricontrolla la fascia, salva
  alt la fascia si è riempita nel frattempo
    S-->>P: "L'orario scelto non è più disponibile"
    P->>S: chiede di nuovo le fasce libere
  else c'è ancora posto
    S-->>P: "Ordine n. 30 inviato - ore 21:30"
  end
```

- Le fasce piene non compaiono: chi ordina 2 pizze vede solo le fasce dove ne restano almeno 2 nel forno; per la consegna solo quelle con meno consegne dei driver in servizio (`server/slots.js:24-57`).
- Con **nessun driver in servizio** la consegna non ha fasce: il cliente legge "Nessun orario disponibile per oggi".
- Due ordini che arrivano nello stesso istante per l'ultimo posto vengono controllati uno alla volta: ne passa uno solo, l'altro riceve "orario non più disponibile" (`server/index.js:267-285`). Provato il 22/10/2026 con due richieste contemporanee.
- Con più pizze di quelle che una fascia accetta (di base 6) nessuna fascia è possibile: l'app scrive di chiamare la pizzeria.
- Gli ordini "Mangia sul posto" non occupano le fasce e non dipendono dagli orari, ma dal 24/10/2026 contano nelle pizze all'ora (vedi "Capacità della cucina e limiti").
- La durata della fascia è una costante in `server/slots.js:5`: per cambiarla si modifica quel file. La capienza dal 24/10/2026 e il preavviso dal 03/11/2026 li decide l'admin.
- Gli ordini annullati (dal 03/11/2026) liberano il loro posto nel forno e per i driver (`server/slots.js:35-57`).
- Da 30 minuti prima dell'ultima fascia del giorno non ci sono più fasce per la serata.
- Il totale lo calcola il server con i prezzi del database (`server/index.js:212-263`).

## Sottosezioni dell'area admin

| Scheda | Cosa fa | File |
|---|---|---|
| Ordini | tre sotto-schede, Cucina, Cassa e Rider (vedi "Cucina, Cassa e Rider"); ordini aggiornati ogni 30 secondi, in fila per urgenza, con il pulsante per il passo successivo e un suono di avviso | `src/Pages/Admin/AdminOrders.js` |
| Menu (dal 03/11/2026) | categorie e piatti: aggiunge, modifica, nasconde ed elimina; prezzo, descrizione, ingredienti, allergeni e foto di ogni piatto (vedi "Gestione del menu") | `src/Pages/Admin/AdminMenu.js`, `src/Pages/Admin/AdminDishForm.js` |
| Incassi (dal 03/11/2026) | per un giorno a scelta: incassato, da incassare e annullati, per tipo di ordine e per pagamento, con l'elenco degli ordini | `src/Pages/Admin/AdminTakings.js` |
| Driver | aggiunge e rimuove driver, li mette o toglie dal servizio, mostra quanti sono in servizio | `src/Pages/Admin/AdminDrivers.js` |
| Consegne | mappa con la pizzeria, la zona e le consegne di oggi colorate per stato; raggio, ordine minimo e fasce di costo (l'indirizzo della pizzeria dal 03/11/2026 è nella scheda Locale) | `src/Pages/Admin/AdminDeliveries.js`, `src/Pages/Admin/DeliveryMap.js` |
| Cucina (fino al 03/11/2026 "Orari") | pizze all'ora, preavviso minimo, pizze massime per ordine, ordini al giorno per telefono | `src/Pages/Admin/AdminKitchen.js` |
| Tablet | registra questo dispositivo su un tavolo, elenca e rimuove i tablet | `src/Pages/Admin/AdminTablets.js` |
| Ristorante | nome, colore principale e logo; le foto dei piatti dal 03/11/2026 sono nella scheda Menu | `src/Pages/Admin/AdminBrand.js` |
| Locale (dal 03/11/2026) | telefono, indirizzo della pizzeria, pagamenti accettati, orari della settimana (per ogni giorno aperto o chiuso, prima e ultima fascia) e date di chiusura | `src/Pages/Admin/AdminPlace.js`, `AdminHours.js`, `AdminClosures.js` |
| Accessi (dal 28/12/2026) | crea, cambia la password e rimuove gli accessi di cuoco, cassa e rider | `src/Pages/Admin/AdminAccounts.js` |

```mermaid
sequenceDiagram
  actor A as Admin
  participant P as App React
  participant S as Server Express
  participant D as Database Neon
  A->>P: scheda "Driver": Luca e Anna in servizio
  P->>S: PATCH /api/admin/drivers
  Note over S,D: ogni fascia ora accetta 2 consegne
  A->>P: scheda "Ordini": consegna n. 31 delle 21:30, sceglie Luca
  P->>S: PUT /api/admin/orders/31/driver
  S->>D: Luca ha già una consegna alle 21:30?
  alt sì
    S-->>P: "Questo driver ha già una consegna allo stesso orario"
  else no
    S->>D: salva Luca sull'ordine 31
    S-->>P: ok, la tendina mostra Luca
  end
```

- Un driver fa **una consegna per fascia**: nella tendina chi è già impegnato a quell'ora è grigio e non selezionabile, e il server lo rifiuta comunque (`server/index.js:487-524`, `src/Pages/Admin/AdminOrders.js:147-172`, `src/Pages/Admin/AdminOrders.js:307-314`). Dal 24/10/2026 la tendina sta solo nella sotto-scheda Rider.
- Nella tendina compaiono anche i driver non in servizio, con la scritta "(non in servizio)", per poterli usare in caso di imprevisti.
- Gli orari sono controllati dal server: ore valide e ultima fascia non prima della prima (`server/index.js:541-576`).
- Togliere un driver dal servizio non cambia le consegne già prenotate: diminuiscono solo i posti delle fasce ancora libere.

## Stati dell'ordine

Aggiunti il 24/10/2026: la cucina vede a che punto è ogni ordine e lavora per orario, non per ora di arrivo.

| Stato | Colore sulla card | Pulsante sulla card |
|---|---|---|
| Nuovo | corallo pieno | "Segna come in preparazione" |
| In preparazione | giallo | "Segna come pronto" |
| Pronto | verde | "Segna come servito", "ritirato" o "consegnato" |
| Servito (sul posto), Ritirato (ritiro), Consegnato (consegna) | grigio | nessuno: l'ordine è completato |
| Annullato (dal 03/11/2026) | rosso tenue, card in grigio | nessuno; si arriva da Nuovo, In preparazione o Pronto con "Annulla ordine" e una conferma |

```mermaid
sequenceDiagram
  actor C as Cliente
  participant S as Server Express
  participant D as Database Neon
  participant P as Scheda Ordini
  actor A as Admin
  C->>S: nuovo ordine
  S->>D: salva l'ordine con stato "Nuovo"
  P->>S: aggiornamento automatico ogni 30 secondi
  S-->>P: c'è un numero d'ordine più alto di prima
  P-->>A: suono di avviso (due note)
  A->>P: "Segna come in preparazione"
  P->>S: PUT /api/admin/orders/12/status
  S->>D: salva lo stato
  S-->>P: elenco aggiornato
```

| Regola | Dettaglio |
|---|---|
| Ordine della lista | prima gli ordini da completare, dal più urgente: orario di ritiro o consegna, oppure ora di arrivo per gli ordini al tavolo; sotto i completati, i più recenti per primi (`server/index.js:462-467`) |
| Cambio di stato | un tocco sul pulsante porta al passo successivo (`src/Pages/Admin/AdminOrders.js:242-250`); non si torna indietro dall'app (scelta del 24/10/2026: più rapido in cucina) |
| Stati validi | solo i 4 dell'elenco, controllati dal server (`server/index.js:36`, `server/index.js:472-485`) e dal database |
| Suono | due note generate dal browser, senza file audio (`src/Pages/Admin/AdminOrders.js:55-71`). Dal pomeriggio del 24/10/2026 dipende dalla sotto-scheda aperta: Cucina per un ordine nuovo, Cassa e Rider per un loro ordine appena diventato pronto (`src/Pages/Admin/AdminOrders.js:120-141`, `src/Pages/Admin/AdminOrders.js:276-280`). Quello che è già stato visto resta ricordato anche cambiando pagina |
| Avviso "suono spento" | se il browser blocca il suono compare una riga che chiede di toccare la pagina; sparisce al primo tocco (`src/Pages/Admin/AdminOrders.js:323-335`, `src/Pages/Admin/AdminOrders.js:370-375`) |

- **Il suono non è immediato**: arriva con l'aggiornamento automatico, quindi fino a 30 secondi dopo l'ordine (subito se si preme "Aggiorna").
- **Il suono richiede un tocco**: i browser suonano solo dopo che la persona ha toccato la pagina. Dopo il login va bene; se si ricarica la pagina restando collegati compare l'avviso "Il browser tiene il suono spento..." finché non si tocca un punto qualsiasi. L'avviso si basa su una funzione che Chrome, Edge e Safari hanno; su un browser che non ce l'ha l'avviso non compare, ma la regola del tocco resta.
- **Solo nella scheda Ordini**: nelle schede Driver, Orari e Tablet e nella pagina del menu il suono non c'è; tornando su Ordini, se nel frattempo sono arrivati ordini nuovi, il suono parte subito (corretto il 24/10/2026: prima restava muto).
- **Scheda del browser in secondo piano**: Chrome rallenta gli aggiornamenti delle schede nascoste da alcuni minuti, quindi il suono può arrivare fino a circa un minuto dopo.
- **Errori di stato**: se si tocca il pulsante per sbaglio non c'è "indietro"; per correggere serve l'editor SQL di Neon (`UPDATE orders SET status = 'nuovo' WHERE id = 12`).
- **Ordini vecchi non completati** restano in cima alla lista finché qualcuno non li completa, perché sono i "più urgenti".
- **Fasce orarie**: un ordine completato continua a contare nei posti della sua fascia (forno e driver), perché quella fascia l'ha comunque occupata.
- Se ci fossero più di 100 ordini da completare, i completati non comparirebbero: per una pizzeria in una sera non succede.
- Lo stato si cambia anche da due dispositivi admin insieme: vince l'ultimo tocco, e l'altro dispositivo lo vede al suo aggiornamento successivo.

| File | Tipo | Complessità | Cosa cambia |
|---|---|---|---|
| `server/db/schema.sql` | modifica (3 righe) | bassa | colonna `status` sugli ordini (`server/db/schema.sql:62-64`) |
| `server/index.js` | modifica | media | stato nell'elenco ordini, nuovo ordine della lista, nuovo servizio per cambiare lo stato |
| `src/api.js` | modifica | bassa | chiamata `setOrderStatus` (`src/api.js:226-231`) |
| `src/Pages/Admin/AdminOrders.js` | modifica | media | stato sulla card, pulsante, suono, avviso "suono spento", frase in alto |
| `src/Pages/Admin/Admin.css` | modifica | bassa | colori degli stati e pulsante a tutta larghezza (`src/Pages/Admin/Admin.css:184-211`) |

Riusa `Button` per il pulsante e lo stile `admin-badge` per lo stato. Tocca le API (un servizio nuovo, uno con un campo in più) e lo schema del database; non tocca variabili d'ambiente, deploy o test.

Prove del 24/10/2026 con un database di prova: ordini dei tre tipi, ogni passo di stato fino a Servito, Ritirato e Consegnato, lista nell'ordine giusto, stato inesistente, ordine inesistente e richiesta senza login rifiutati; suono solo per un ordine nuovo (non al primo caricamento, non con "Aggiorna" senza novità, non dopo un cambio di stato); con le regole normali di Chrome sui suoni: suona dopo il login, suona tornando dalla pagina del menu se nel frattempo è arrivato un ordine, dopo un ricaricamento resta spento e mostra l'avviso, dopo un tocco suona di nuovo; confermato anche dalla prova dell'utente; database senza la colonna che la riceve al riavvio del server con gli ordini in stato "Nuovo"; schermate su PC e smartphone, nessun errore in console.

## Cucina, Cassa e Rider (24/10/2026, pomeriggio)

La scheda "Ordini" è divisa in tre sotto-schede, una per chi lavora sugli ordini. Cassa e Rider vedono solo ordini che il cuoco ha già segnato come pronti.

| Sotto-scheda | Chi la usa | Ordini che vede | Cosa può fare | Suono |
|---|---|---|---|---|
| Cucina | cuoco | tutti gli ordini Nuovi e In preparazione (tavolo, ritiro, consegna) e quelli al tavolo già Pronti | Nuovo → In preparazione → Pronto; per i tavoli anche Pronto → Servito | quando arriva un ordine nuovo |
| Cassa | cassa | ritiri Pronti | Pronto → Ritirato | quando un ritiro diventa pronto |
| Rider | ragazzo delle consegne | consegne Pronte | sceglie il driver dalla tendina; Pronto → Consegnato | quando una consegna diventa pronta |

```mermaid
sequenceDiagram
  actor K as Cuoco (Cucina)
  actor C as Cassa
  actor R as Rider
  participant S as Server
  S-->>K: suono, ordine nuovo #34 (consegna)
  K->>S: In preparazione, poi Pronto
  S-->>R: #34 compare nella sotto-scheda Rider, suono
  R->>S: sceglie il driver Luca
  R->>S: al ritorno "Segna come consegnato"
  Note over K,C: un ritiro pronto va invece alla Cassa, che lo segna Ritirato
```

- Le regole di ogni sotto-scheda sono in `src/Pages/Admin/AdminOrders.js:82-118`; la card dell'ordine è la stessa per tutte e tre (`src/Pages/Admin/AdminOrders.js:175-253`).
- Sotto gli ordini da lavorare c'è "Completati oggi", in grigio: per la Cucina i tavoli serviti, per la Cassa i ritiri, per il Rider le consegne.
- Accanto al nome di ogni sotto-scheda c'è il numero di ordini da lavorare, per esempio "Cassa (1)".
- Ogni dispositivo ricorda l'ultima sotto-scheda aperta (`src/api.js:37-41`): il tablet della cucina si riapre su Cucina, il telefono del rider su Rider.
- Il suono parte solo nella sotto-scheda aperta: se la Cassa è aperta, una consegna pronta non suona.
- Fuori dalla sotto-scheda Rider la consegna mostra il driver solo come testo ("Driver: Luca" o "Nessun driver assegnato").
- Il pulsante "Segna come..." sta sempre in fondo alla card: card vicine di lunghezza diversa hanno i pulsanti alla stessa altezza (`src/Pages/Admin/Admin.css`, classi `admin-order-card` e `admin-order-body`).
- Le barre di scorrimento di tutto il sito sono sottili e grigie, in tinta con lo sfondo scuro (`src/index.css`).
- Tutti entrano con lo stesso login admin: non ci sono ancora account separati per cuoco, cassa e rider, quindi ognuno può aprire anche le altre schede.
- Provato il 24/10/2026 nel browser: ordine nuovo con suono in Cucina, ritiro portato a Pronto che passa alla Cassa, consegna pronta che non suona in Cassa, ritiro pronto che suona in Cassa, driver scelto e consegna segnata nel Rider, sotto-scheda ricordata dopo il ricaricamento, schermate su PC e telefono, nessun errore in console.

## Consegna, limiti, ringraziamento e aspetto del locale (24/10/2026)

Sei punti fatti insieme il 24/10/2026: i "Prossimi passi" da 8 a 15 (le foto sì, la gestione completa del menu del punto 5 no), più la capienza della cucina del punto 7.

### Consegna: zona, costo e ordine minimo

| Regola | Valore di partenza | Chi la cambia |
|---|---|---|
| Consegne attive | solo dopo che l'admin ha salvato l'indirizzo della pizzeria; prima il cliente legge "Le consegne non sono ancora disponibili" | admin, scheda "Consegne" |
| Zona servita | cerchio di 5 km dalla pizzeria, in linea d'aria (non lungo le strade) | admin, scheda "Consegne" |
| Costo di consegna | a fasce di distanza: fino a 3 km 2 euro, fino a 5 km 3 euro; oltre l'ultima fascia, fino al raggio, vale l'ultima | admin, da 1 a 6 fasce |
| Ordine minimo | 10 euro di pizze, senza il costo di consegna | admin |
| Indirizzo | scelto tra i suggerimenti mentre si scrive; se il suggerimento non ha il numero civico compare un campo "Numero civico" | codice |

```mermaid
sequenceDiagram
  actor C as Cliente
  participant P as App React
  participant F as Photon
  participant S as Server Express
  C->>P: scrive "via calefati 50 bari"
  P->>F: cerca indirizzi italiani, i più vicini alla pizzeria per primi
  F-->>P: suggerimenti con le coordinate
  C->>P: sceglie "Via Alessandro Maria Calefati, 70121 Bari"
  P->>S: GET /api/delivery/quote con le coordinate
  S-->>P: 0,2 km, nella zona, costo 1,50 euro
  P-->>C: "Consegna (0,2 km) 1,50 euro" e totale con la consegna
  C->>P: numero civico, orario e "Conferma ordine"
  P->>S: POST /api/orders con indirizzo e coordinate
  S->>S: ricontrolla zona, minimo e costo
  S-->>P: ordine salvato con distanza e costo
```

- Il server ricalcola sempre distanza, zona, costo e minimo (`server/index.js:244-262`, `server/delivery.js:42-51`): quello che mostra l'app è solo un'anteprima.
- I suggerimenti arrivano da **Photon**, servizio gratuito basato su OpenStreetMap, chiamato direttamente dal browser (`src/api.js:127-171`). Partono dopo 4 lettere e una pausa di 0,4 secondi, per non caricare il servizio (`src/Components/AddressField/AddressField.js:7-8`).
- Il campo indirizzo è un componente nuovo riusabile, `AddressField`: lo usano il carrello e l'indirizzo della pizzeria nell'admin.
- **Scheda admin "Consegne"**: mappa OpenStreetMap con la pizzeria, il cerchio della zona e un punto per ogni consegna di oggi, colorato come lo stato dell'ordine; toccando il punto si vedono numero, cliente, orario, stato, indirizzo, telefono, driver e totale. Si aggiorna da sola ogni 30 secondi. Sotto ci sono le impostazioni (indirizzo della pizzeria, raggio, minimo, fasce).
- Le consegne arrivate prima del 24/10/2026 non hanno coordinate: la scheda le conta come "senza posizione".
- Sulla card dell'ordine compare la riga "Consegna (0,2 km)" con il costo; il totale lo comprende.
- Nomi e indirizzi nei fumetti della mappa sono inseriti come testo semplice, perché li scrivono i clienti (`src/Pages/Admin/DeliveryMap.js:21-34`).

### Telefono controllato mentre si scrive

- Valgono solo numeri italiani: cellulari che iniziano con 3 (9 o 10 cifre) e fissi che iniziano con 0, con o senza +39; spazi, punti e trattini si possono scrivere. Stessa regola nell'app e nel server (`src/api.js:182`, `server/index.js:65-71`).
- Il messaggio rosso compare uscendo dal campo o premendo "Conferma ordine", che non parte finché il numero non è valido.
- Il server salva il numero solo con le cifre (per esempio `3331234567`), così lo stesso numero scritto in modi diversi conta come uno solo nei limiti.
- Il campo di testo comune `TextField` ha un'opzione nuova, `error`: mostra il messaggio sotto il campo e il bordo rosso.

### Schermata "Grazie" dopo l'ordine

- Dopo l'invio compare a tutto schermo "Grazie per l'ordine!" con numero, tipo, tavolo o nome, orario e totale, e fuochi d'artificio di spicchi di pizza, pomodori, fette di salame e mozzarelle disegnati in CSS (componente `src/Components/ThankYou/`).
- Dopo 6 secondi, o toccando "Nuovo ordine", torna al menu; una barra mostra il tempo che resta (`src/Components/ThankYou/ThankYou.js:6`).
- Tavolo, nome, telefono, indirizzo, numero civico e orario si svuotano subito dopo l'invio (`src/Components/Orders/Orders.js:85-99`): sul tablet il cliente successivo trova tutto pulito. Il tipo di ordine scelto nella tendina resta.
- Chi ha attivato "riduci animazioni" nel telefono o nel computer vede la schermata senza fuochi d'artificio.

### Capacità della cucina e limiti

| Limite | Valore di partenza | Vale per | Messaggio al cliente |
|---|---|---|---|
| Pizze all'ora | 24 | ogni fascia di 15 minuti accetta un quarto (6) di pizze da ritirare o consegnare; ogni ora intera (per esempio 20:00-21:00) accetta 24 pizze contando anche quelle ordinate al tavolo in quell'ora | le fasce piene non compaiono |
| Pizze massime per ordine | 10 | solo ritiro e consegna: un tavolo grande può sempre ordinare | "Puoi ordinare al massimo 10 pizze: per ordini più grandi chiama la pizzeria" |
| Ordini al giorno per telefono | 3 | ritiro e consegna con lo stesso numero nella stessa giornata (ora italiana) | "Con questo numero sono già stati fatti troppi ordini oggi: per altri ordini chiama la pizzeria" |
| Password admin sbagliate | 5 | dalla stessa rete: dopo la quinta il login si blocca per 15 minuti | "Troppe password sbagliate: riprova tra 15 minuti" |

- I primi tre si cambiano nella scheda "Orari", sezione "Cucina e limiti" (`src/Pages/Admin/AdminKitchen.js`); il blocco del login è fisso nel codice (`server/auth.js:13-54`).
- Gli ordini al tavolo **contano ma non si bloccano**: se in un'ora il tavolo ha già usato molte pizze, ritiro e consegna vedono meno fasce libere, ma chi è seduto può sempre ordinare (scelta del 24/10/2026). Il conto per ora è in `server/slots.js:24-57`.
- Esempio: 24 pizze all'ora e 10 pizze ordinate al tavolo alle 20:10. Nell'ora 20:00-21:00 restano 14 pizze: chi vuole ritirare 2 pizze trova ancora le fasce delle 20, fino a 6 per fascia. Provato il 24/10/2026 con 12 pizze all'ora.
- Il blocco del login ricorda i tentativi nella memoria del server: un riavvio lo azzera. ⚠️ Online il server deve sapere quanti "intermediari" (proxy) ci sono tra il visitatore e lui, altrimenti tutti i visitatori sembrano la stessa rete e cinque errori di chiunque bloccano tutti. Il numero va in `TRUST_PROXY_HOPS` su Render (`server/index.js:82`): nei forum di Render si parla di 3, da verificare dopo la messa online.
- Non c'è un limite per indirizzo di rete sugli ordini al tavolo: i tablet del locale escono tutti dallo stesso indirizzo e verrebbero bloccati insieme.

### Aspetto del locale (white label) e foto delle pizze

- **Scheda admin "Ristorante"** (`src/Pages/Admin/AdminBrand.js`): nome del locale, colore principale scelto tra 8 tinte leggibili con il testo bianco, logo, e una foto per ogni pizza (carica, cambia, togli). Dal 03/11/2026 le foto stanno nella scheda Menu, dentro ogni piatto.
- Il colore corallo prima era scritto a mano 39 volte in 12 file; ora è una variabile di colore unica in `src/index.css`, che l'app sostituisce con quella scelta (`src/brand.js:14-27`). Lo stesso vale per titolo e icona della scheda del browser: il logo diventa l'icona.
- Nome, colore e logo vengono ricordati dal browser, così alla visita successiva la pagina parte già con quelli giusti.
- Il nome nel menu si vede esattamente come lo scrive l'admin (prima ogni parola prendeva la maiuscola).
- **Foto**: rotonde al posto della pizza disegnata; toccandole si apre "Maggiori info" con la foto grande (il popup `Modal` ha un'opzione nuova, `image`). Senza foto resta la pizza disegnata.
- Le immagini vengono rimpicciolite nel browser prima dell'invio (foto 800 pixel, logo 256 pixel) e salvate nel database Neon: nessun servizio o account in più. Il server accetta solo JPEG, PNG e WebP, controllati dai primi byte del file, al massimo 1 MB (`server/images.js:5-14`). Ogni foto ha un indirizzo che cambia quando la si sostituisce, così i browser la tengono in memoria senza riscaricarla.
- **Foto di partenza**: 8 foto gratuite di Pexels (licenza libera, citazione non obbligatoria), in `server/db/photos/`, circa 1 MB in tutto. Un database nuovo le carica da solo al primo avvio (`server/db.js:32-41`); per un database creato prima si lancia `npm run load-photos` nella cartella `server/`. Sono foto generiche di pizze: per esempio "Prosciutto e Funghi" mostra solo i funghi e "Marinara" ha un po' di formaggio. L'admin le può sostituire.
- **Icona e nome di partenza**: al posto del logo di React ora c'è uno spicchio di pizza (`public/favicon.svg`, `public/logo192.png`, `public/logo512.png`), il titolo della scheda è "Restaurant Manager" e l'app installata sul telefono si chiama "Ristorante". Il file `public/favicon.ico` (logo di React) è stato tolto.

### Piccole cose

- Il test automatico (`src/App.test.js`) cercava la scritta "learn react" del progetto di partenza e falliva: ora simula il server e controlla che l'app mostri nome e colore del locale e il menu ricevuto. Passa.
- Tolti i due avvisi di variabili non usate in `src/Components/Modal/Modal.js` e `src/Components/Sidebar/Sidebar.js`: il controllo del codice non segnala più niente.

### File toccati

| File | Tipo | Complessità | Cosa cambia |
|---|---|---|---|
| `server/db/schema.sql` | modifica | media | tabella `settings` (una riga di impostazioni), tabella `images`, colonne della consegna sugli ordini |
| `server/index.js` | modifica | alta | telefono italiano, limiti, consegna, blocco login, servizi per consegna, cucina, aspetto e immagini |
| `server/slots.js` | modifica | media | capienza da impostazioni e limite per ora |
| `server/delivery.js`, `server/images.js`, `server/scripts/load-photos.js` | nuovi | media | distanza e costo; controllo e salvataggio immagini; caricamento foto di partenza |
| `server/auth.js` | modifica | bassa | blocco dopo 5 password sbagliate |
| `server/db.js`, `server/package.json`, `server/.env.example` | modifica | bassa | foto al primo avvio, comando `load-photos`, variabile `TRUST_PROXY_HOPS` |
| `server/db/photos/` | nuovi | bassa | 8 foto di partenza |
| `src/api.js` | modifica | media | consegna, suggerimenti Photon, telefono, aspetto, invio immagini |
| `src/brand.js` | nuovo | media | nome, colore e logo per tutta l'app |
| `src/Components/AddressField/`, `src/Components/ThankYou/` | nuovi | media | campo indirizzo con suggerimenti; schermata "Grazie" |
| `src/Components/Orders/Orders.js` e `.css` | modifica | alta | telefono, indirizzo, costo, minimo, campi svuotati; tolto il vecchio riepilogo laterale dopo l'invio |
| `src/Components/TextField/`, `src/Components/Modal/`, `src/Components/Card/` | modifica | bassa | opzione `error`; opzione `image`; foto rotonda cliccabile |
| `src/Pages/Admin/AdminDeliveries.js`, `DeliveryMap.js`, `AdminKitchen.js`, `AdminBrand.js`, `resizeImage.js` | nuovi | alta | schede Consegne e Ristorante, sezione Cucina e limiti |
| `src/Pages/Admin/Admin.js`, `AdminHours.js`, `AdminOrders.js`, `Admin.css` | modifica | bassa | schede nuove, costo di consegna sulla card, stili |
| `src/Pages/Home/Home.js` e `.css`, `src/App.js`, `src/index.css` | modifica | bassa | nome e logo dal server, variabili di colore |
| 11 file `.css` e `Sidebar.js` | modifica | bassa | corallo sostituito dalle variabili di colore |
| `public/index.html`, `public/manifest.json`, icone | modifica | bassa | titolo, nome e icona di partenza |
| `package.json` | modifica (1 riga) | bassa | libreria **Leaflet 1.9.4** per la mappa (nuova dipendenza, approvata il 24/10/2026) |

| Tocca | Sì/No | Dettaglio |
|---|---|---|
| API o contratti tra servizi | sì | servizi nuovi (vedi tabella API); `POST /api/orders` per la consegna vuole anche `customerLat` e `customerLon`; `GET /api/admin/orders` ha 4 campi in più |
| Schema del database | sì | 2 tabelle nuove e 4 colonne nuove sugli ordini, aggiunte da sole all'avvio anche su un database esistente |
| Configurazioni di deploy e variabili d'ambiente | sì | `TRUST_PROXY_HOPS` su Render (facoltativa, vedi sopra) |
| Test esistenti | sì | l'unico test è stato riscritto e ora passa |

Prove del 24/10/2026 con un database di prova, su PC e smartphone: telefoni validi e non validi; schermata "Grazie" e campi vuoti; pizze all'ora con ordini al tavolo simulati; limite di pizze per ordine e di ordini per telefono; blocco dopo 5 password sbagliate; consegna dentro e fuori zona, sotto il minimo, senza coordinate e prima di configurare la pizzeria; suggerimenti reali di Photon con numero civico mancante; mappa con fumetti; cambio di nome, colore, logo e foto con aggiornamento immediato del sito; un file SVG travestito da PNG e un file troppo grande rifiutati. Nessun errore in console; test automatico e controllo del codice puliti.

## Gestione del menu (03/11/2026)

Prima pizze, prezzi e ingredienti si cambiavano solo con comandi SQL. Ora c'è la scheda admin **"Menu"**, seconda dopo "Ordini".

| Cosa | Come si fa | Regole |
|---|---|---|
| Aggiungere una categoria | campo "Nome della nuova categoria" e "Aggiungi categoria" | da 2 a 40 caratteri; nome unico, senza distinguere maiuscole ("Pizze" e "pizze" sono la stessa); va in fondo |
| Rinominare una categoria | "Rinomina", poi "Salva" o Invio | stesse regole |
| Ordine delle schede del menu | frecce su e giù accanto a ogni categoria | la prima non sale, l'ultima non scende |
| Eliminare una categoria | "Elimina" | solo se non ha piatti, nemmeno nascosti; altrimenti messaggio |
| Aggiungere un piatto | "Aggiungi piatto": nome, categoria, prezzo, descrizione, ingredienti, allergeni, foto, "Visibile nel menu dei clienti" | nome da 2 a 60 caratteri, unico nella sua categoria; prezzo da 0,10 a 500 euro; descrizione fino a 300 caratteri |
| Modificare un piatto | "Modifica" sulla riga: lo stesso form si apre al posto della riga | si salva tutto insieme con "Salva", foto compresa; "Annulla" non salva niente |
| Togliere o rimettere un piatto nel menu | "Togli dal menu" / "Rimetti nel menu" sulla riga, oppure la spunta nel form | un piatto tolto resta nell'admin con l'etichetta "Non nel menu" |
| Eliminare un piatto | nel form "Elimina piatto", poi "Sì, elimina" | solo se non è mai stato ordinato; altrimenti messaggio che invita a togliere la spunta "Visibile nel menu dei clienti" |

```mermaid
sequenceDiagram
  actor A as Admin
  participant P as Scheda Menu
  participant S as Server Express
  participant D as Database Neon
  A->>P: "Aggiungi piatto": Tiramisù, Dolci, 4,50 euro, allergeni Glutine, Uova, Latte, foto
  P->>P: rimpicciolisce la foto (800 pixel)
  A->>P: "Salva"
  P->>S: POST /api/admin/dishes
  S->>D: controlla categoria e nome doppio, salva il piatto
  S-->>P: numero del piatto nuovo
  P->>S: PUT /api/admin/images/dish-10 con la foto
  S-->>P: ok, la lista si ricarica
  Note over P,D: il menu dei clienti mostra subito la scheda "Dolci" con il Tiramisù
```

| Campo | Come si salva | Dove lo vede il cliente |
|---|---|---|
| Allergeni | caselle dei 14 allergeni che la legge obbliga a dichiarare (Reg. UE 1169/2011): Glutine, Crostacei, Uova, Pesce, Arachidi, Soia, Latte, Frutta a guscio, Sedano, Senape, Sesamo, Solfiti, Lupini, Molluschi (`server/index.js:42-59`). Nel database restano un testo come prima, per esempio "Glutine, Latte" | "Maggiori info", riga "Intolleranze", come prima |
| Ingredienti | testo libero separato da virgole; il server toglie spazi e virgole in più ("mascarpone,uova , caffè,," diventa "mascarpone, uova, caffè") | "Maggiori info", riga nuova "Ingredienti", solo se scritti (`src/Components/Modal/Modal.js:24-26`); anche la ricerca li usa, come prima |
| Foto | prima nella scheda Ristorante, ora dentro il piatto; rimpicciolita nel browser e inviata con "Salva" | card e "Maggiori info", come prima |

- **Piatto nascosto**: sparisce dal menu dei clienti, e una categoria senza piatti visibili sparisce come scheda (`server/index.js:113-131`). Se un cliente lo aveva già nel carrello, all'invio legge "Alcuni piatti non sono più disponibili" (`server/index.js:251`).
- **Perché non si elimina un piatto già ordinato**: ogni ordine passato mostra il nome dei suoi piatti leggendolo dal piatto. Il server controlla gli ordini prima di eliminare, e anche se un ordine arriva nello stesso istante (`server/index.js:1005-1031`).
- **Cambiare nome o prezzo**: il prezzo nuovo vale solo per gli ordini nuovi, quelli passati tengono il prezzo pagato. Il **nome nuovo** invece compare anche negli ordini passati (per esempio "Margherita" rinominata "Margherita DOP"), perché il nome non è copiato nell'ordine.
- **"Lattosio" diventa "Latte"**: il menu di partenza scriveva "Lattosio", che non è uno dei 14 nomi di legge (l'allergene è il latte, lattosio compreso). È cambiato in `server/db/seed.sql`, che vale solo per un database nuovo. Su un database già esistente con "Lattosio" la casella "Latte" risulterebbe vuota e al primo salvataggio la voce andrebbe persa. Oggi non succede: su Neon non c'è ancora nessun database e quello di prova si ricrea a ogni sessione.
- **Foto e piatto nuovo**: il piatto viene creato prima e la foto inviata subito dopo, perché il nome della foto contiene il numero del piatto. Se l'invio della foto non riesce, il piatto è già salvato: premendo di nuovo "Salva" viene aggiornato, senza crearne un secondo (`src/Pages/Admin/AdminDishForm.js:87-109`).
- **Un form alla volta**: aprendo "Modifica" su un altro piatto, o "Aggiungi piatto", il form aperto si chiude senza salvare.
- **Ordine dei piatti** dentro una categoria: quello di inserimento, come prima. Spostare i piatti non è stato chiesto.
- **Due admin insieme**: vince l'ultimo salvataggio. Se uno cambia l'ordine delle categorie mentre l'altro ne aggiunge una, il primo legge "Le categorie sono cambiate nel frattempo: ricarica la pagina".
- **Testi**: la scheda dice "piatto" e non "pizza", perché le categorie possono contenere anche altro (dolci, bibite...). La nota sotto la foto dice ancora "Senza foto il menu mostra la pizza disegnata", perché il disegno di ricambio è una pizza per tutti i piatti.

| File | Tipo | Complessità | Cosa cambia |
|---|---|---|---|
| `server/db/schema.sql` | modifica (3 righe) | bassa | colonna `is_visible` sui piatti, aggiunta da sola all'avvio anche su un database esistente (`server/db/schema.sql:20-21`) |
| `server/db/seed.sql` | modifica (7 righe) | bassa | "Lattosio" diventa "Latte" |
| `server/index.js` | modifica | alta | menu dei clienti solo con piatti visibili; ordini rifiutati con piatti nascosti; 9 servizi nuovi per categorie e piatti con i controlli (`server/index.js:728-1031`) |
| `src/api.js` | modifica | bassa | 9 chiamate nuove (`src/api.js:263-296`) |
| `src/Pages/Admin/AdminMenu.js`, `AdminDishForm.js` | nuovi | alta | scheda Menu e form del piatto |
| `src/Pages/Admin/PickImageButton.js` | nuovo, spostato | bassa | pulsante "Carica foto" prima interno alla scheda Ristorante, ora comune a Ristorante e Menu |
| `src/Pages/Admin/AdminBrand.js` | modifica | media | tolte le foto dei piatti; resta il logo |
| `src/Pages/Admin/Admin.js`, `Admin.css` | modifica | bassa | scheda "Menu" e suoi stili |
| `src/Components/TextField/` | modifica | bassa | opzione `multiline` per i testi lunghi (descrizione) |
| `src/Components/Modal/Modal.js`, `src/Components/Card/Card.js` | modifica | bassa | riga "Ingredienti" in "Maggiori info" |

| Tocca | Sì/No | Dettaglio |
|---|---|---|
| API o contratti tra servizi | sì | 9 servizi admin nuovi (vedi tabella API); `GET /api/menu` non restituisce più i piatti nascosti; `POST /api/orders` rifiuta i piatti nascosti |
| Schema del database | sì | 1 colonna nuova, aggiunta da sola all'avvio |
| Configurazioni di deploy e variabili d'ambiente | no | |
| Test esistenti | no | l'unico test passa senza modifiche |

Prove del 03/11/2026 con un database di prova. Servizi chiamati direttamente: categoria doppia (anche con maiuscole diverse), nome troppo corto, categoria inesistente, ordine delle categorie incompleto, eliminazione di una categoria con piatti, piatto doppio nella stessa categoria, prezzo con millesimi o a zero, allergene non in elenco, piatto nascosto che sparisce dal menu e viene rifiutato in un ordine, nome cambiato che compare in un ordine passato con il prezzo vecchio, eliminazione di un piatto ordinato rifiutata e di uno mai ordinato riuscita, richiesta senza login rifiutata. Nel browser su PC e smartphone: piatto nuovo con categoria, allergeni e ingredienti; foto caricata dal form; piatto tolto dal menu; categoria rinominata e spostata in cima; messaggi di eliminazione rifiutata; "Maggiori info" del cliente con gli ingredienti; scheda nascosta quando il suo unico piatto è nascosto. Nessun errore in console oltre ai rifiuti voluti del server; test automatico e compilazione puliti.

## Locale, pagamenti, chiusure, annullamento e incassi (03/11/2026)

Sette punti scelti dall'utente il 03/11/2026 dall'analisi di cosa mancava (i numeri 2, 3, 5, 6, 9, 11 e 12 di quell'elenco). Gli altri sono in "Prossimi passi" > "Sviluppi futuri".

| Cosa mancava | Cosa c'è ora | Dove |
|---|---|---|
| Il sito diceva "chiama la pizzeria" ma il numero non c'era da nessuna parte | telefono del locale nella scheda **Locale**; compare nella finestra "Info" (toccandolo parte la chiamata) e nei messaggi "chiama la pizzeria al ..." | `server/index.js:126-127`, `src/Components/Orders/Orders.js:59` |
| Il cliente non vedeva indirizzo, orari e chiusure | pulsante **"Info"** accanto al nome del locale: indirizzo, telefono, pagamenti, orari per ritiro e consegna, prossime 5 chiusure | `src/Components/PlaceInfo/PlaceInfo.js`, `GET /api/info` (`server/index.js:1165-1174`) |
| Un ordine non si poteva annullare | **"Annulla ordine"** su ogni card non completata, con conferma "Sì, annulla / No" | `src/Pages/Admin/AdminOrders.js:189-306`, `server/index.js:556-580` |
| Il sito non diceva come si paga | per ritiro e consegna il cliente sceglie **Contanti** o **Carta o bancomat** tra quelli accettati; la scelta è sulla card ("Paga con carta o bancomat"), al tavolo "Paga in cassa" | `src/Components/Orders/Orders.js:48-58`, `server/index.js:251-257`, `server/index.js:290-297` |
| Ferie e festivi non si potevano inserire; preavviso fisso | **date di chiusura** dal-al con motivo nella scheda Locale; **preavviso** nella scheda Cucina | `src/Pages/Admin/AdminClosures.js`, `server/slots.js:35-39`, `server/slots.js:66-75` |
| Nessun totale e nessuno storico | scheda **Incassi** per giorno | `src/Pages/Admin/AdminTakings.js`, `server/index.js:1267-1280` |
| La rotellina "Admin" la vedevano anche i clienti | la vede solo un dispositivo dove l'admin ha fatto il login | `src/Components/Sidebar/Sidebar.js:12-22` |
| Icone del menu laterale sempre bianche; README di React | icona bianca solo sulla pagina aperta, colorata sulle altre; README in inglese con funzioni, tecnologie, struttura, avvio e due schermate | `src/Components/Sidebar/Sidebar.js:12-14`, `README.md`, `doc/menu_screenshot.png`, `doc/admin_screenshot.png` |

```mermaid
sequenceDiagram
  actor C as Cliente
  participant P as App React
  participant S as Server Express
  participant D as Database Neon
  actor A as Admin
  A->>S: scheda Locale: chiusura dal 24/12 al 26/12, "Natale"
  C->>P: 24/12, sceglie "Ritira"
  P->>S: GET /api/slots
  S->>D: oggi è in un periodo di chiusura?
  S-->>P: nessuna fascia, chiusura "Natale"
  P-->>C: "Oggi siamo chiusi: Natale."
  Note over C,A: un altro giorno
  C->>P: sceglie orario, "Carta o bancomat", "Conferma ordine"
  P->>S: POST /api/orders con il metodo di pagamento
  S->>D: il metodo è tra quelli accettati? salva
  A->>S: il cliente chiama per disdire: "Annulla ordine", "Sì, annulla"
  S->>D: stato "annullato": il posto nel forno e per il rider torna libero
```

### Regole

| Regola | Dettaglio |
|---|---|
| Annullamento | possibile da Nuovo, In preparazione e Pronto, in tutte e tre le sotto-schede; non dopo il completamento e non si ripristina. Il server rifiuta l'annullamento di un ordine completato e qualsiasi cambio su un ordine annullato |
| Dove finisce un ordine annullato | sotto "Completati e annullati oggi", in grigio con l'etichetta "Annullato": in Cucina tutti gli annullati, in Cassa i ritiri, in Rider le consegne. Sparisce dalla mappa delle consegne |
| Cosa libera | il posto nella fascia e nell'ora del forno, il driver a quell'ora e il conteggio degli ordini al giorno per telefono (chi disdice può riordinare). Non conta negli incassi |
| Pagamenti | l'admin attiva contanti, carta o entrambi (almeno uno). Con un solo metodo il carrello lo scrive senza far scegliere. Il server rifiuta un metodo non attivo. Il pagamento online non c'è (commissioni, fuori dal costo zero) |
| Chiusure | periodo dal-al (un giorno solo = stessa data), motivo facoltativo fino a 60 caratteri; non si inseriscono periodi già passati e quelli finiti spariscono da soli. Valgono per ritiro e consegna; gli ordini al tavolo restano possibili, come per gli orari della settimana |
| Preavviso | da 0 a 240 minuti, di base 30 |
| Telefono e indirizzo del locale | facoltativi; telefono solo italiano, salvato con le sole cifre; l'indirizzo va scelto dai suggerimenti ed è anche il centro della zona di consegna: senza, le consegne sono ferme (prima stava nella scheda Consegne) |
| Incassi | il giorno di un ordine è quello dell'orario di ritiro o consegna, o dell'arrivo per il tavolo, in ora italiana. Incassato = ordini completati; da incassare = ancora in corso; annullati a parte, barrati. Per tipo di ordine: incassati più da incassare. Per pagamento: solo l'incassato. Somme fatte in centesimi, senza errori di arrotondamento |
| Rotellina "Admin" | compare solo se in questo browser c'è un login admin valido, o quando la pagina admin è già aperta. La prima volta si entra scrivendo `/#/Admin` in fondo all'indirizzo del sito (da salvare nei preferiti). Dopo "Esci" sparisce cambiando pagina |

- **Ordini di prima del 03/11/2026**: non hanno il metodo di pagamento; la card scrive "Pagamento non indicato" e gli Incassi li contano in una riga a parte.
- **Database esistente**: le colonne nuove e la tabella delle chiusure si aggiungono da sole all'avvio. La regola che controlla gli stati dell'ordine viene tolta e rimessa con "annullato" a ogni avvio (`server/db/schema.sql:150-152`): su un database grande sarebbe un piccolo lavoro in più all'avvio, per una pizzeria è trascurabile.
- **Orari nella finestra Info**: sono la prima e l'ultima fascia di ritiro e consegna, non l'orario di apertura della sala; per questo il titolo è "Orari per ritiro e consegna".
- **Schede su telefono**: le schede admin ora sono nove e la barra scorre di lato. La linea sotto la scheda aperta è stata alzata di 3 pixel, altrimenti la barra che scorre la taglierebbe.
- **Finestra Info** si chiude toccando un punto qualsiasi, come "Maggiori info" del piatto.
- **Più file in comune**: i nomi dei giorni ora stanno in `src/api.js` e li usano sia la scheda Locale sia la finestra Info.

| File | Tipo | Complessità | Cosa cambia |
|---|---|---|---|
| `server/db/schema.sql` | modifica | media | telefono, pagamenti accettati e preavviso nelle impostazioni; metodo di pagamento e stato "annullato" sugli ordini; tabella `closures` (`server/db/schema.sql:134-161`) |
| `server/slots.js` | modifica | media | preavviso dalle impostazioni, giorni di chiusura, annullati esclusi dai conteggi; `todayClosure` |
| `server/index.js` | modifica | alta | pagamento nell'ordine, telefono nei messaggi, annullamento, servizi Info, Locale, chiusure e incassi; consegne senza indirizzo; preavviso nella cucina |
| `src/api.js` | modifica | bassa | chiamate nuove; nomi dei giorni, metodi di pagamento e date in formato italiano |
| `src/Pages/Admin/AdminPlace.js`, `AdminClosures.js`, `AdminTakings.js` | nuovi | alta | schede Locale e Incassi |
| `src/Pages/Admin/Admin.js`, `AdminHours.js`, `AdminKitchen.js`, `AdminDeliveries.js`, `AdminOrders.js`, `Admin.css` | modifica | media | schede riordinate, orari dentro Locale, preavviso, indirizzo tolto da Consegne, annullamento e pagamento sulle card, stili |
| `src/Components/PlaceInfo/` | nuovo | bassa | finestra Info |
| `src/Components/Modal/Modal.js` | modifica | bassa | opzione `children` per un contenuto libero |
| `src/Components/Orders/` | modifica | media | scelta del pagamento, "Oggi siamo chiusi", numero nei messaggi |
| `src/Pages/Home/` | modifica | bassa | pulsante Info, informazioni lette dal server |
| `src/Components/Sidebar/Sidebar.js` | modifica | bassa | rotellina solo per l'admin, colore delle icone |
| `src/Components/TextField/TextField.css` | modifica | bassa | calendario chiaro sullo sfondo scuro anche per le date |
| `README.md`, `doc/menu_screenshot.png`, `doc/admin_screenshot.png` | modifica e nuovi | bassa | README del progetto |

| Tocca | Sì/No | Dettaglio |
|---|---|---|
| API o contratti tra servizi | sì | servizi nuovi (vedi tabella API); `POST /api/orders` per ritiro e consegna vuole `paymentMethod`; `PUT /api/admin/delivery` non prende più l'indirizzo; `GET /api/slots` dice se oggi è chiuso; `GET`/`PUT /api/admin/kitchen` hanno il preavviso |
| Schema del database | sì | 4 colonne nelle impostazioni, 1 sugli ordini, 1 tabella nuova, regola degli stati allargata; tutto aggiunto da solo all'avvio |
| Configurazioni di deploy e variabili d'ambiente | no | |
| Test esistenti | no | l'unico test passa senza modifiche |

Prove del 03/11/2026 con un database di prova. Servizi chiamati direttamente: telefono troppo corto accettato come fisso valido (stessa regola dei clienti), nessun metodo di pagamento, indirizzo senza coordinate, preavviso fuori limite; chiusura passata, al contrario, con una data inesistente; chiusura di oggi che toglie tutte le fasce e la toglie di nuovo; ordine senza pagamento, con troppe pizze (messaggio con il numero), con un metodo non attivo; fascia piena che si libera annullando l'ordine; annullamento doppio, cambio di stato su un annullato, annullamento di un completato rifiutati; incassi del giorno e giorno non valido. Nel browser su PC e telefono: scheda Locale con chiusura aggiunta e date al contrario bloccate dal browser; schede Cucina e Consegne; annullamento con conferma; Incassi; cliente senza rotellina e admin con; finestra Info; carrello che chiede il pagamento; "Oggi siamo chiusi: Inventario."; pagamento sulla card. Nessun errore in console; test automatico e compilazione puliti.

## Note, stato per il cliente, password, accessi e aggiunte (28/12/2026)

Cinque punti presi da "Sviluppi futuri".

| Cosa mancava | Cosa c'è ora | Dove |
|---|---|---|
| Il cliente non poteva scrivere "senza cipolla" o "citofono rotto" | campo **note** facoltativo nel carrello, per tutti i tipi di ordine; sulla card dell'ordine è un riquadro ambra sopra i piatti | `server/index.js:235`, `src/Pages/Admin/AdminOrders.js:247` |
| Dopo "Grazie" il cliente non sapeva a che punto era l'ordine | **riquadro in cima al menu**, sullo stesso dispositivo che ha ordinato: "Ordine n. 12, In preparazione"; si aggiorna da solo e sparisce quando l'ordine è completato | `src/Components/OrderStatus/OrderStatus.js`, `server/index.js:504-517` |
| La password admin si cambiava solo dal terminale | pulsante **"Cambia password"** accanto a "Esci", solo per l'admin | `src/Pages/Admin/AdminPassword.js`, `server/index.js:622-666` |
| Tutti entravano con lo stesso login e vedevano tutto | **accessi separati**: cuoco, cassa e rider vedono solo la loro parte degli Ordini; il blocco è sul server, non solo sulla pagina | `server/auth.js:107-129`, `server/index.js:707-716` |
| Niente doppia mozzarella, impasto senza glutine, pizza baby | **aggiunte per categoria** con il prezzo in più o in meno; il cliente le spunta quando aggiunge il piatto | `src/Pages/Admin/AdminExtras.js`, `src/Components/ExtrasPicker/ExtrasPicker.js`, `server/index.js:1146-1158` |

```mermaid
sequenceDiagram
  actor C as Cliente
  participant P as App React
  participant S as Server Express
  participant D as Database Neon
  actor K as Cuoco
  C->>P: Margherita con doppia mozzarella, nota "ben cotta"
  P->>S: POST /api/orders con aggiunte e nota
  S->>D: le aggiunte sono di quella categoria? calcola il prezzo, salva
  S-->>P: numero ordine e codice segreto
  P-->>C: riquadro "Ordine n. 12, Ricevuto"
  K->>S: entra con il suo accesso, vede solo la Cucina
  K->>S: "Segna come in preparazione"
  P->>S: ogni 30 secondi: stato dell'ordine 12, con il codice
  S-->>P: in preparazione
  P-->>C: riquadro "Ordine n. 12, In preparazione"
```

### Chi vede e fa cosa

| Accesso | Ordini che vede | Cosa può fare |
|---|---|---|
| Admin | tutti | tutto, come prima |
| Cuoco | tutti | porta un ordine fino a Pronto; segna Servito solo quelli al tavolo; annulla quelli non ancora passati a cassa o rider |
| Cassa | ritiri pronti, ritirati e annullati | sui ritiri pronti: Ritirato o annulla |
| Rider (un accesso per tutti) | consegne pronte, consegnate e annullate | sulle consegne pronte: sceglie il driver, Consegnato o annulla |

### Regole delle nuove funzioni

| Regola | Dettaglio |
|---|---|
| Note | una per ordine, fino a 200 caratteri; gli a capo restano; una nota vuota non viene salvata |
| Cosa legge il cliente | Ricevuto, In preparazione, Pronto ("sta arrivando al tavolo", "puoi ritirarlo", "sta per partire"), Annullato con il telefono del locale e il pulsante "Chiudi" |
| Chi può leggere lo stato | solo il dispositivo che ha ordinato, con un codice segreto; nel database c'è la sua impronta. La risposta contiene numero, tipo, stato e orario: niente nome, telefono, indirizzo o piatti. Un codice sbagliato e un ordine inesistente danno la stessa risposta |
| Ordini ricordati | gli ultimi 5, per 24 ore; la lettura avviene ogni 30 secondi e solo con la pagina aperta davanti |
| Cambio password | serve la password attuale; la nuova va da 8 a 200 caratteri; gli altri dispositivi dell'admin devono rientrare |
| Accessi del personale | nome utente da 2 a 40 caratteri, unico; password da 8 a 200; cambiarla o rimuovere l'accesso scollega subito chi lo sta usando. Gli account admin non si toccano da qui |
| Blocco dopo 5 password sbagliate | vale insieme per login e cambio password, per indirizzo di rete. Dal 28/12/2026 il conto riparte da zero solo quando entra l'admin: altrimenti un dipendente potrebbe provare la password admin all'infinito. ⚠️ Quindi 5 errori del personale in 15 minuti bloccano i nuovi ingressi, admin compreso, per 15 minuti; chi è già dentro continua a lavorare |
| Aggiunte | nome da 2 a 40 caratteri, unico nella categoria; prezzo da -50 a 50 euro; massimo 20 per categoria e 10 per piatto; il prezzo di un piatto non scende mai sotto zero |
| Aggiunte nel carrello | lo stesso piatto con aggiunte diverse sta su righe separate; senza aggiunte nella categoria il piatto entra subito, come prima |
| Aggiunte e ordini passati | ogni ordine tiene una copia di nome e prezzo: rinominare o eliminare un'aggiunta non cambia ordini e incassi già fatti |
| Aggiunte e allergeni | l'elenco delle intolleranze del piatto **non cambia** con le aggiunte: la finestra scrive "Per allergie o intolleranze chiedi conferma al personale" |

- **Database esistente**: colonne e tabella nuove si aggiungono da sole all'avvio; gli account già creati restano admin.
- **Aggiunte che si escludono** ("Baby" e "Maxi" insieme): oggi il cliente può spuntarle entrambe, non c'è una regola che lo impedisca.
- **App e server vanno pubblicati insieme**: la card dell'ordine si aspetta le aggiunte dal server nuovo.
- **Aggiunta eliminata mentre è nel carrello di un cliente**: l'ordine viene rifiutato con il nome del piatto da togliere e il menu si ricarica da solo, così il cliente sceglie di nuovo.
- **Tablet condiviso**: svuotando il carrello la nota si cancella, così non parte con l'ordine del cliente successivo.
- **Prezzo con la virgola**: il campo delle aggiunte la accetta con qualsiasi lingua del browser. ⚠️ Il campo prezzo del piatto, che c'era già, con un browser in inglese legge "4,50" come 450: non toccato.

| Tocca | Sì/No | Dettaglio |
|---|---|---|
| API o contratti tra servizi | sì | servizi nuovi (vedi tabella API); `POST /api/orders` accetta `notes` ed `extraIds`, facoltativi, e restituisce `trackCode`; il login restituisce `role`; un accesso senza permesso riceve 403 |
| Schema del database | sì | 2 colonne sugli ordini, 1 sulle righe dell'ordine, 1 sugli admin, 1 tabella nuova; tutto aggiunto da solo all'avvio |
| Configurazioni di deploy e variabili d'ambiente | no | |
| Test esistenti | no | l'unico test passa senza modifiche |

Prove del 28/12/2026 con un database di prova: 705 controlli sui servizi (note, stato, password, accessi con 225 cambi di stato, aggiunte), avvio del server nuovo su un database creato con la versione precedente, percorso completo nel browser Chromium a misura di telefono, tablet e PC. Non provati: telefoni veri, Safari e Firefox, tablet registrato con le aggiunte, suono degli avvisi con i nuovi accessi.

## Componenti riusabili

Regola dal 22/10/2026: se una schermata ha bisogno di un elemento che esiste già si usa lo stesso componente; se gli manca qualcosa gli si aggiunge un'opzione facoltativa, senza cambiare chi lo usa già.

| Componente | Cosa fa | Opzioni | Dove si usa |
|---|---|---|---|
| `Button` (`src/Components/Button/Button.js`) | pulsante | `variant`: "primary" (corallo) o "secondary" (scuro con bordo grigio); `className` per spazi e dimensioni decisi dalla pagina | carrello ("Conferma ordine", "Nuovo ordine", "Torna al menu"), "Riprova" del menu, tutte le schede admin |
| `TextField` (`src/Components/TextField/TextField.js`) | campo per testo, numero, telefono, password, orario | le stesse di un campo normale (`type`, `placeholder`, `value`...); con `type="password"` compare da solo un occhio che mostra o nasconde la password (dal 24/10/2026); `error`: messaggio rosso sotto il campo (dal 24/10/2026); `multiline`: campo su più righe con lo stesso aspetto (dal 03/11/2026) | carrello (tavolo, nome, telefono, indirizzo), login admin, Driver, Orari, Tablet, Menu |
| `DropdownField` (`src/Components/DropdownField/DropdownField.js:6-13`) | tendina | `selectedIndex`: voce mostrata decisa da fuori; `disabledIndexes`: voci grigie non selezionabili; la larghezza la decide la pagina che la usa | tipo di ordine nel menu, driver sulle consegne, categoria del piatto (Menu) |
| `ListRow` (`src/Components/ListRow/ListRow.js`) | riga di un elenco: titolo e nota a sinistra, pulsanti o campi a destra | `title`, `note`, contenuto a destra | schede Driver, Orari, Tablet, Ristorante, Menu |
| `useAdminError` (`src/Pages/Admin/useAdminError.js`) | messaggio d'errore delle schede admin; con la sessione scaduta torna al login | | tutte le schede admin |
| `AddressField` (`src/Components/AddressField/AddressField.js`), dal 24/10/2026 | campo indirizzo con i suggerimenti di Photon; l'indirizzo vale solo se scelto dall'elenco | `value`, `onChange`, `onSelect` (indirizzo scelto con le coordinate), `center` (indirizzi vicini per primi), `placeholder`, `error` | carrello (consegna), scheda Consegne (pizzeria) |
| `Modal` (`src/Components/Modal/Modal.js`) | finestra sopra la pagina, si chiude toccando | `image` dal 24/10/2026: foto grande in alto; `ingredients` dal 03/11/2026: riga "Ingredienti", solo se scritti; `children` dal 03/11/2026: contenuto libero al posto di descrizione e allergeni; `closeOnInsideTap` dal 28/12/2026: con `false` si chiude solo toccando fuori | "Maggiori info" del piatto, finestra Info del locale, aggiunte |
| `PlaceInfo` (`src/Components/PlaceInfo/PlaceInfo.js`), dal 03/11/2026 | finestra Info del locale, costruita con `Modal` | `name`, `info` (da `GET /api/info`), `onClose` | menu del cliente |
| `ExtrasPicker` (`src/Components/ExtrasPicker/ExtrasPicker.js`), dal 28/12/2026 | finestra con le aggiunte da spuntare e il prezzo che si aggiorna, costruita con `Modal` | `dish`, `onAdd`, `onClose` | menu del cliente |
| `OrderStatus` (`src/Components/OrderStatus/OrderStatus.js`), dal 28/12/2026 | riquadro con lo stato degli ordini inviati dal dispositivo, costruito con `ListRow` | `lastOrder` (ordine appena inviato), `phone` | menu del cliente |
| `PickImageButton` (`src/Pages/Admin/PickImageButton.js`), dal 03/11/2026 | pulsante che apre la scelta di una foto dal dispositivo | `label`, `variant`, `disabled`, `onPick` (foto scelta) | logo (Ristorante), foto del piatto (Menu) |

- Restano con uno stile proprio perché non sono pulsanti normali: la barra "Vedi ordine" su smartphone, i pulsanti +/- delle quantità, le fasce orarie del carrello, "Aggiungi" della card (fa parte della card cliccabile) e il campo di ricerca (ha l'icona e un suo stile).
- Cambi visibili: il testo dei campi del carrello passa da 14 a 15 px e il pulsante "Riprova" prende lo stile comune (un po' più stretto, con l'ombra). Il resto è uguale: confrontate le schermate prima e dopo su PC e smartphone.
- Prove del 22/10/2026 su PC e smartphone: ordine di ritiro completo, ordine al tavolo con e senza numero, "Torna al menu", login errato e giusto, driver assegnato e tolto dalla tendina, driver aggiunto, tolto dal servizio e rimosso, giorno chiuso e riaperto, tablet registrato e annullato, sessione scaduta che riporta al login. Nessun avviso in console.
- **Occhio sul campo password** (24/10/2026): ogni campo password ha a destra un occhio; toccandolo la password diventa leggibile e l'icona diventa un occhio sbarrato, toccandolo di nuovo torna nascosta (`src/Components/TextField/TextField.js:9-40`, stile in `src/Components/TextField/TextField.css:21-56`). Le due icone sono disegnate in SVG (`src/Components/Assets/EyeIcon.js`, `src/Components/Assets/EyeOffIcon.js`) perché il font di icone del progetto non ha l'occhio. Su Edge l'occhio del browser viene nascosto, così non ne compaiono due. Oggi l'unico campo password è quello del login admin. Provato il 24/10/2026 su smartphone: mostra, nasconde, la password scritta resta uguale.

## Dati salvati

```mermaid
erDiagram
  categories ||--o{ dishes : "contiene"
  categories ||--o{ extras : "ha"
  orders ||--|{ order_items : "è composto da"
  dishes ||--o{ order_items : "compare in"
  tablets ||--o{ orders : "invia"
  drivers ||--o{ orders : "consegna"
  admins ||--o{ admin_sessions : "ha"
  settings {
    int id PK "sempre 1, una sola riga"
    int pizzas_per_hour "di base 24"
    int max_dishes_per_order "di base 10"
    int max_orders_per_phone "di base 3"
    text pizzeria_address "vuoto finché l'admin non lo sceglie"
    float pizzeria_lat
    float pizzeria_lon
    numeric delivery_radius_km "di base 5"
    numeric delivery_min_order "di base 10 euro"
    jsonb delivery_fees "fasce: fino a km, costo"
    text restaurant_name "di base Wellness Pizza"
    text accent_color "di base #ec7d6a"
    text logo_url
    text pizzeria_phone "solo cifre, facoltativo"
    boolean accepts_cash "contanti"
    boolean accepts_card "carta o bancomat"
    int min_notice_minutes "preavviso, di base 30"
  }
  closures {
    int id PK
    date first_day
    date last_day
    text reason "motivo, facoltativo"
  }
  images {
    text key PK "logo oppure dish-numero"
    text content_type "JPEG, PNG o WebP"
    bytea data "l'immagine"
    timestamp updated_at
  }
  opening_hours {
    int weekday PK "1 lunedì ... 7 domenica"
    boolean is_open
    time first_slot "prima fascia"
    time last_slot "ultima fascia"
  }
  drivers {
    int id PK
    text name
    boolean is_active "in servizio"
  }
  categories {
    int id PK
    text name "Pizze, Piatti Caldi..."
    int position "ordine delle schede"
  }
  extras {
    int id PK
    int category_id FK
    text name "unico nella categoria"
    numeric price "euro, negativo se costa meno"
  }
  dishes {
    int id PK
    int category_id FK
    text name
    text description
    numeric price "euro"
    text allergens "tra i 14 di legge, mostrati come Intolleranze"
    text ingredients "separati da virgola, facoltativi"
    text image_url "indirizzo della foto, vuoto senza foto"
    boolean is_visible "nel menu dei clienti"
  }
  tablets {
    int id PK
    int table_number
    text code_hash "impronta del codice segreto"
    timestamp created_at
  }
  orders {
    int id PK
    text order_type "sul_posto, ritiro, consegna"
    int tablet_id FK "solo da tablet registrato"
    int table_number "copiato al momento dell'ordine"
    text customer_name "ritiro e consegna"
    text customer_phone "ritiro e consegna"
    text customer_address "solo consegna"
    timestamp scheduled_at "orario di ritiro o consegna"
    int driver_id FK "solo consegna, scelto dall'admin"
    text status "nuovo, in_preparazione, pronto, completato, annullato"
    text payment_method "contanti o carta, solo ritiro e consegna"
    text notes "note del cliente, facoltative"
    text track_hash "impronta del codice per seguire lo stato"
    float customer_lat "solo consegna, dal suggerimento"
    float customer_lon "solo consegna"
    numeric delivery_km "distanza in linea d'aria"
    numeric delivery_fee "costo di consegna, compreso nel totale"
    numeric total
    timestamp created_at
  }
  order_items {
    int id PK
    int order_id FK
    int dish_id FK
    int quantity
    numeric unit_price "prezzo al momento dell'ordine, aggiunte comprese"
    jsonb extras "copia di nome e prezzo delle aggiunte"
  }
  admins {
    int id PK
    text username
    text password_hash "scrypt, mai in chiaro"
    text role "admin, cuoco, cassa, rider"
  }
  admin_sessions {
    text token_hash PK
    int admin_id FK
    timestamp expires_at "12 ore"
  }
```

- Tabelle in `server/db/schema.sql`, menu iniziale (8 pizze con prezzi indicativi) in `server/db/seed.sql`. I 7 giorni di `opening_hours` vengono creati all'avvio del server con l'orario 19:00-23:00 (`server/db/schema.sql:36-38`).
- Se si rimuove un driver, le sue consegne passate restano senza driver.
- `ingredients` dal 03/11/2026 si compila dalla scheda Menu e si vede in "Maggiori info". `image_url` dal 24/10/2026 punta alla foto salvata nella tabella `images`.
- Dal 03/11/2026 categorie, piatti e prezzi si cambiano dalla scheda admin Menu, senza comandi SQL.

## Servizi del server (API)

| Indirizzo | Cosa fa | Chi può usarlo |
|---|---|---|
| `GET /api/health` | risponde "ok" e sveglia il database | tutti |
| `GET /api/menu` | categorie con almeno un piatto visibile, ognuna con i suoi piatti visibili | tutti |
| `GET /api/slots?type=ritiro&dishes=2` | fasce orarie ancora libere per quel tipo e quel numero di pizze; se oggi è un giorno di chiusura, il motivo | tutti |
| `POST /api/orders` | salva un ordine e restituisce numero, costo di consegna e totale | tutti |
| `GET /api/orders/:id/status` | numero, tipo, stato e orario di un ordine | chi ha inviato l'ordine, con il codice ricevuto (`X-Order-Code`) |
| `GET /api/delivery` | se le consegne sono attive, zona, ordine minimo e fasce di costo | tutti |
| `GET /api/delivery/quote?lat=...&lon=...` | distanza, se è nella zona e costo per un indirizzo | tutti |
| `GET /api/settings` | nome, colore e logo del locale | tutti |
| `GET /api/info` | telefono, indirizzo, orari, prossime 5 chiusure e pagamenti accettati | tutti |
| `GET /api/images/:key` | logo o foto di un piatto | tutti |
| `POST /api/admin/login` e `/logout` | entrata e uscita | admin e personale |
| `PUT /api/admin/password` | cambia la password dell'admin collegato | admin |
| `GET` / `POST /api/admin/accounts`, `PUT /api/admin/accounts/:id/password`, `DELETE /api/admin/accounts/:id` | elenca, crea, cambia la password e rimuove gli accessi del personale | admin |
| `GET /api/admin/orders` | 100 ordini, prima quelli da completare, con tavolo o cliente, tipo, ora, stato, driver, piatti, totale | admin e personale, ognuno i suoi |
| `PUT /api/admin/orders/:id/status` | cambia lo stato di un ordine o lo annulla | admin e personale, ognuno i suoi |
| `PUT /api/admin/orders/:id/driver` | assegna o toglie il driver di una consegna | admin e rider |
| `GET` / `PUT /api/admin/opening-hours` | legge e salva gli orari dei 7 giorni | admin |
| `GET` / `POST` / `PATCH` / `DELETE /api/admin/drivers` | elenca, aggiunge, mette in servizio o toglie, rimuove driver | admin; il personale solo l'elenco |
| `GET` / `POST` / `DELETE /api/admin/tablets` | elenca, registra e rimuove tablet | admin |
| `GET` / `PUT /api/admin/delivery` | legge zona e pizzeria e salva raggio, minimo e fasce di costo (l'indirizzo dal 03/11/2026 con `/api/admin/place`) | admin |
| `GET` / `PUT /api/admin/kitchen` | legge e salva pizze all'ora, pizze per ordine, ordini per telefono, preavviso | admin |
| `GET` / `PUT /api/admin/place` | legge e salva telefono, indirizzo della pizzeria e pagamenti accettati | admin |
| `GET` / `POST /api/admin/closures`, `DELETE /api/admin/closures/:id` | elenca le chiusure non ancora finite, ne aggiunge una, la toglie | admin |
| `GET /api/admin/takings?day=2026-11-03` | tutti gli ordini di un giorno, annullati compresi | admin |
| `PUT /api/admin/brand` | salva nome e colore | admin |
| `PUT` / `DELETE /api/admin/images/:key` | carica (il corpo è l'immagine) o toglie il logo o la foto di un piatto | admin |
| `GET /api/admin/menu` | tutte le categorie, anche vuote, con il numero di piatti; tutti i piatti, anche nascosti; elenco dei 14 allergeni | admin |
| `POST /api/admin/categories`, `PUT` / `DELETE /api/admin/categories/:id` | aggiunge, rinomina, elimina (solo vuota) una categoria | admin |
| `PUT /api/admin/categories/order` | salva il nuovo ordine di tutte le categorie | admin |
| `POST /api/admin/categories/:id/extras`, `PUT` / `DELETE /api/admin/extras/:id` | aggiunge, modifica, elimina un'aggiunta di una categoria | admin |
| `POST /api/admin/dishes`, `PUT` / `PATCH` / `DELETE /api/admin/dishes/:id` | aggiunge, modifica, mostra o nasconde, elimina (solo mai ordinato) un piatto | admin |

Rispetto al piano iniziale `GET /api/categories` e `GET /api/dishes` sono diventati un solo `GET /api/menu`: una sola chiamata, utile quando il server si sta svegliando.

## Fasi di lavoro

| Fase | Cosa si fa | Stato |
|---|---|---|
| 1. Grafica PC | 8 pizze, card con pizza disegnata in CSS, carrello con quantità e totale, tipo di ordine, bug "Maggiori info" corretto | fatta |
| 2. Account | account gratuiti su Neon e Render | **da fare (tu)** |
| 3. Database e server | server Express, tabelle, menu dal database | fatta, provata con un database Postgres locale |
| 4. Tablet e tavoli | registrazione tablet, tavolo automatico o scritto a mano | fatta |
| 5. Area admin | login, ordini, tablet, script per creare l'admin | fatta |
| 6. Responsive | smartphone: menu in basso, carrello a tutto schermo con barra "Vedi ordine"; tablet verticale e orizzontale | fatta |
| 7. Online | server su Render, app su GitHub Pages | **da fare insieme**: file pronti, servono gli account |
| 8. Sottosezioni admin | schede Driver e Orari, driver sulle consegne, fasce calcolate da orari e driver in servizio | fatta |
| 9. Componenti riusabili | pulsante, campo di testo, tendina e riga comuni a menu cliente e admin | fatta |
| 10. Stati dell'ordine | stato con pulsante sulla card, lista per urgenza, suono per gli ordini nuovi | fatta il 24/10/2026, vedi "Stati dell'ordine" |
| 11. Consegna | indirizzi suggeriti, zona, costo a fasce, ordine minimo, scheda Consegne con mappa | fatta il 24/10/2026 |
| 12. Telefono e ringraziamento | numero italiano controllato nel campo, schermata "Grazie" e campi vuoti | fatta il 24/10/2026 |
| 13. Cucina e limiti | pizze all'ora, pizze per ordine, ordini per telefono, blocco del login | fatta il 24/10/2026 |
| 14. Aspetto del locale | nome, colore, logo e foto delle pizze dall'admin; icona e titolo di partenza | fatta il 24/10/2026 |
| 15. Piccole cose | test automatico riscritto, avvisi tolti | fatta il 24/10/2026 |
| 16. Cucina, Cassa e Rider | ordini divisi per chi ci lavora, suono per sotto-scheda | fatta il 24/10/2026 |
| 17. Gestione del menu | scheda Menu: categorie e piatti, allergeni, ingredienti, foto, piatti nascosti | fatta il 03/11/2026, vedi "Gestione del menu" |
| 18. Locale, pagamenti, chiusure, annullamento, incassi | schede Locale e Incassi, finestra Info, scelta del pagamento, annullamento, chiusure e preavviso, rotellina admin, icone, README | fatta il 03/11/2026, vedi "Locale, pagamenti, chiusure, annullamento e incassi" |
| 19. Note, stato, password, accessi, aggiunte | note sull'ordine, stato per il cliente, cambio password, accessi di cuoco, cassa e rider, aggiunte per categoria | fatta il 28/12/2026, vedi "Note, stato per il cliente, password, accessi e aggiunte" |

Prove fatte il 22/10/2026 su PC (1440x900), smartphone (390x844), tablet verticale (820x1180) e orizzontale (1180x820): ordine al tavolo scritto a mano, consegna, errore senza tavolo, login sbagliato e giusto, registrazione tablet, ordine con tavolo automatico, ordine visto dall'admin. Le API sono state provate anche con dati sbagliati (tavolo mancante, telefono non valido, piatto inesistente, codice tablet falso, CORS da un sito non autorizzato).

Prove della fase 8 (22/10/2026): nessun driver in servizio = nessuna fascia di consegna; con 2 driver la terza consegna nella stessa fascia viene rifiutata; stesso driver su due consegne alla stessa ora rifiutato; driver inesistente, giorno chiuso, ora non valida e ultima fascia prima della prima rifiutati; schede Driver, Orari e Ordini provate dal browser su PC, smartphone e tablet.

## Come provarlo sul PC

| Passo | Comando o azione |
|---|---|
| 1 | in `server/` copiare `.env.example` in `.env` e mettere in `DATABASE_URL` l'indirizzo del database Neon |
| 2 | in `server/`: `npm install`, poi `npm run create-admin -- <nome> <password>` (password di almeno 8 caratteri) |
| 3 | in `server/`: `npm run dev` (server su `http://localhost:4000`) |
| 4 | nella cartella principale: `npm start` (app su `http://localhost:3000`, legge l'indirizzo del server da `.env.development`) |
| 5 | solo per un database creato prima del 24/10/2026: in `server/` `npm run load-photos` per le foto di partenza |
| 6 | aprire `http://localhost:3000/#/Admin`; area admin > Locale: scegliere l'indirizzo della pizzeria e salvare, altrimenti le consegne restano ferme; lì anche telefono, pagamenti, orari e chiusure |

## Come metterlo online

| Passo | Dove | Cosa fare |
|---|---|---|
| 1 | neon.com | creare il progetto e copiare la "connection string" |
| 2 | PC | creare l'admin sul database Neon con il passo 2 della tabella sopra |
| 3 | render.com | New > Web Service > repository RestaurantManager; Root Directory `server`; Build Command `npm ci`; Start Command `npm start`; piano Free |
| 4 | Render > Environment | `DATABASE_URL` = connection string di Neon; `ALLOWED_ORIGINS` = `https://josecontis.github.io`; `TRUST_PROXY_HOPS` = numero di intermediari davanti al server (⚠️ da verificare, i forum di Render dicono 3) |
| 5 | GitHub > Settings > Pages | Source: "GitHub Actions" |
| 6 | GitHub > Settings > Secrets and variables > Actions > Variables | `API_URL` = indirizzo del servizio Render (senza `/` finale) |
| 7 | PC | `git push` su main: GitHub Actions pubblica l'app su `https://josecontis.github.io/RestaurantManager/` |
| 8 | area admin online (indirizzo del sito con `/#/Admin` in fondo) | scheda Locale: indirizzo, telefono, pagamenti, orari; scheda Ristorante: nome, colore e logo se diversi da quelli di partenza; scheda Menu: piatti e prezzi veri |

La versione di Node su Render è fissata a 22 dal campo `engines` di `server/package.json`.

## Tabella impatti

| File | Tipo | Cosa cambia |
|---|---|---|
| `src/Components/Tab/Tab.js` | modifica | schede e piatti arrivano dal server; tipi di ordine presi da `src/api.js`; filtro della ricerca su categoria, nome, descrizione e ingredienti, senza distinguere maiuscole e accenti |
| `src/Components/SearchField/SearchField.js` | modifica | il campo di ricerca comunica il testo scritto (prima non era collegato a niente) |
| `src/Components/Card/Card.js` | modifica | pulsante "Aggiungi", prezzo in euro, "Maggiori info" non aggiunge più il piatto |
| `src/Components/DropdownField/DropdownField.js` | modifica | comunica l'opzione scelta; riusabile: chi la usa può decidere la voce mostrata e le voci non selezionabili. È la stessa tendina nel menu cliente e per il driver nell'admin. Tolto un campo nascosto che si ripeteva uguale in ogni tendina, aggiunta la `key` che React chiedeva |
| `src/Components/Orders/Orders.js` | modifica | carrello, campi per tavolo o cliente, invio, conferma, barra "Vedi ordine" su smartphone |
| `src/Pages/Home/Home.js` | modifica | carica il menu, gestisce carrello, tipo di ordine e invio |
| `src/Pages/Admin/` (7 file `.js` + `Admin.css`) | nuovi | area admin: login, ordini con scelta del driver, driver, orari, tablet, gestione errori comune |
| `src/Components/Button/`, `src/Components/TextField/`, `src/Components/ListRow/` (`.js` + `.css`) | nuovi | componenti comuni a menu cliente e admin |
| `src/api.js` | nuovo | tutte le chiamate al server e la memoria del browser (tablet e admin) |
| `src/App.js` | modifica | `HashRouter`, `/` apre il menu, rotta `/Admin` |
| `src/Components/Sidebar/Sidebar.js` | modifica | la voce "Settings" diventa "Admin"; l'icona attiva segue l'indirizzo |
| file `.css` di Card, Tab, Orders, Home, Sidebar, SearchField, DropdownField, Modal | modifica | grafica nuova e regole per smartphone e tablet; il popup "Maggiori info" resta visibile anche scorrendo; la tendina aperta ha bordo grigio e angoli arrotondati e resta sopra le card; la larghezza della tendina del menu ora è decisa in `src/Components/Tab/Tab.css` |
| `package.json` | modifica (1 riga) | `"homepage": "."`, necessario per GitHub Pages |
| `.env.development` | nuovo | indirizzo del server sul PC |
| `.github/workflows/deploy.yml` | nuovo | pubblicazione su GitHub Pages a ogni push su main |
| `.gitignore` | modifica (3 righe aggiunte) | esclude `server/node_modules` e `server/.env` |
| `server/` (`index.js`, `db.js`, `auth.js`, `slots.js`, `db/schema.sql`, `db/seed.sql`, `scripts/create-admin.js`, `package.json`, `.env.example`) | nuovi | server, database, login admin, tablet, fasce orarie, orari di apertura, driver |

| Tocca | Sì/No | Dettaglio |
|---|---|---|
| API o contratti tra servizi | sì | i servizi della tabella API |
| Schema del database | sì | database nuovo, 9 tabelle |
| Configurazioni di deploy e variabili d'ambiente | sì | `DATABASE_URL`, `ALLOWED_ORIGINS` su Render; `API_URL` su GitHub; `homepage`; workflow GitHub Actions |
| Test esistenti | no | l'unico test (`src/App.test.js:4-8`) cerca "learn react" e **fallisce già da prima** di questo lavoro. Non l'ho toccato (riscritto il 24/10/2026, vedi "Piccole cose") |

## Note e rischi

- **Prima visita lenta**: dopo 15 minuti senza visite il server su Render impiega circa un minuto a ripartire.
- **Password**: `DATABASE_URL` solo su Render e in `server/.env` (escluso da git). La password admin passata a `npm run create-admin` resta nella cronologia del terminale: per una prova va bene.
- **Server pubblico**: chiunque conosca l'indirizzo può inviare ordini "sul posto" scrivendo un tavolo qualsiasi. Per una prova è accettabile. Dal 24/10/2026 il login admin si blocca dopo 5 password sbagliate e ritiro e consegna hanno limiti per telefono e per ordine.
- **Coordinate della consegna**: il server controlla solo che siano in Italia. Chi manda richieste a mano, senza l'app, potrebbe scrivere coordinate vicine alla pizzeria con un indirizzo lontano; l'admin se ne accorge dalla mappa.
- **Photon e OpenStreetMap**: gratuiti e senza account, ma senza garanzia: se Photon non risponde il cliente legge "Suggerimenti non disponibili" e non può scegliere l'indirizzo. L'indirizzo che il cliente scrive viene inviato a Photon (servizio di komoot, Germania) per avere i suggerimenti. Se un giorno servisse più affidabilità, l'alternativa valutata è Geoapify (gratis fino a 3.000 richieste al giorno, con account). Google è stato scartato: chiede un account di fatturazione con carta.
- **Dati OpenStreetMap incompleti**: in Italia molti civici non ci sono; per questo il campo "Numero civico" compare quando il suggerimento non lo ha. Anche la qualità della ricerca varia: "via roma 1 molfetta" ha proposto solo un "Viale Molfetta" a Riccione.
- **Avvisi**: le variabili non usate in `Modal.js` e `Sidebar.js` sono state tolte il 24/10/2026. La pubblicazione usa ancora `CI: false`. L'avviso della `key` mancante nella tendina è stato corretto il 22/10/2026.
- **Limiti gratuiti**: Neon 1 GB, Render 750 ore al mese; Render dichiara che il piano gratuito non è per la produzione. Offerte verificate il 22/10/2026. Le immagini occupano poco: le 8 foto di partenza circa 1 MB.
- **Fuori da questo lavoro**: gestione del menu dall'area admin (pizze, prezzi, ingredienti; fatta il 03/11/2026), icone del menu laterale sempre bianche (corrette il 03/11/2026), date speciali di chiusura (ferie, festivi; fatte il 03/11/2026), accesso dei driver dal loro telefono. Quelli da fare sono nella sezione "Prossimi passi".
- **Pubblicazione automatica in errore**: dal 22/10/2026 ogni push su main fa partire GitHub Actions, che fallisce con "Get Pages site failed" perché GitHub Pages non è ancora attivo (passo 5 di "Come metterlo online"). GitHub segna il commit con una X rossa e può mandare una mail: smette da solo dopo la messa online.
- **Database già esistente**: la colonna `driver_id` è dentro la creazione della tabella `orders`, quindi un database creato prima di questa fase non la riceve da solo. Su Neon non c'è ancora nessun database, quindi oggi non serve niente; il database di prova sul PC l'ho aggiornato a mano.

## Prossimi passi

Cose da fare prossimamente, nell'ordine suggerito. Al 03/11/2026 sono fatti i punti 2-15: resta la messa online.

### Da completare

| # | Cosa | Perché serve | Note |
|---|---|---|---|
| 1 | **Messa online** (fasi 2 e 7) | oggi tutto gira solo sul PC, con un database di prova che sparisce | account Neon e Render, impostazioni GitHub, push |
| 2 | Componenti riusabili: pulsante e campo di testo comuni | **fatto il 22/10/2026**, vedi "Componenti riusabili" | |
| 3 | Componenti riusabili: sistemare la tendina | **fatto il 22/10/2026** | |
| 4 | Componenti riusabili nell'admin | **fatto il 22/10/2026** | |
| 5 | **Gestione del menu dall'admin** | **fatto il 03/11/2026**, vedi "Gestione del menu" | gli ingredienti servono anche al chatbot (idea A) |
| 6 | **Stati dell'ordine**, **avviso sonoro** per un ordine nuovo, **ordini ordinati per orario** | **fatto il 24/10/2026**, vedi "Stati dell'ordine" | |
| 7 | **Orari: date speciali di chiusura** (ferie, festivi) e **preavviso** modificabile dall'admin | **fatto il 03/11/2026**, vedi "Locale, pagamenti, chiusure, annullamento e incassi"; la capienza della cucina il 24/10/2026 | |
| 8 | **Consegna: zona servita, costo di consegna, ordine minimo** | **fatto il 24/10/2026**, vedi "Consegna, limiti, ringraziamento e aspetto del locale" | |
| 9 | **Piccole cose**: limite ai tentativi di login admin, test automatico, avvisi React | **fatto il 24/10/2026** | |
| 10 | **Indirizzi suggeriti mentre si scrive** | **fatto il 24/10/2026** con Photon (OpenStreetMap, gratuito) invece di Google, che chiede una carta di credito | le coordinate salvate servono anche all'idea C |
| 11 | **Controllo del numero di telefono nell'app** | **fatto il 24/10/2026**: solo numeri italiani, messaggio sotto il campo | |
| 12 | **Dopo l'ordine: campi puliti o schermata di ringraziamento** | **fatto il 24/10/2026**: schermata "Grazie" con fuochi d'artificio, poi campi vuoti | |
| 13 | **Ordini ripetuti e troppi ordini** | **fatto il 24/10/2026** come capacità della cucina (pizze all'ora), pizze per ordine e ordini al giorno per telefono | non c'è un limite per indirizzo di rete (i tablet del locale lo condividono); si collega ancora all'idea B (ordini doppi) |
| 14 | **Icona della scheda del browser e sito "white label"** | **fatto il 24/10/2026**: nome, colore e logo dalla scheda Ristorante; icona e titolo di partenza nuovi | dal 03/11/2026 anche il menu si cambia dall'admin (punto 5) |
| 15 | **Foto vere delle pizze, visibili e cliccabili** | **fatto il 24/10/2026**: foto rotonde nelle card, grandi toccandole, 8 foto di partenza | |

### Sviluppi futuri (analisi del 03/11/2026)

Dall'analisi di tutto il sito fatta il 03/11/2026: l'utente ha scelto di fare subito Locale, annullamento, pagamenti, chiusure, incassi, rotellina admin, icone e README, e di tenere qui il resto per quando servirà. Verificati nel codice il 03/11/2026. Note, stato per il cliente, cambio password, accessi separati e aggiunte sono stati fatti il 28/12/2026 e tolti da questa tabella.

| Cosa manca | Perché serve | Note per quando si comincia |
|---|---|---|
| **Messa online** (punto 1) | oggi il sito funziona solo sul PC | account Neon e Render da creare (utente); poi attivare GitHub Pages, così smette anche l'errore della pubblicazione automatica |
| **Ordini per i giorni successivi** | oggi si prenota solo per lo stesso giorno (decisione 10) | scelta del giorno nel carrello; tocca fasce, chiusure e incassi |
| **Privacy** | il sito raccoglie nome, telefono e indirizzo senza informativa e li conserva per sempre | per una demo va bene; con clienti veri servono informativa e un tempo di conservazione. ⚠️ Da verificare con chi se ne intende |
| **Mappa Google** e **ordini vicini allo stesso driver** | indicati dall'utente il 24/10/2026, vedi sotto | |
| **Idee AI** | vedi "Nuove idee con l'AI" | il chatbot sul menu ora ha gli ingredienti |

### Da fare più avanti (indicati dall'utente il 24/10/2026)

L'utente li descriverà meglio quando si comincerà.

| Cosa | Note già note |
|---|---|
| **Mappa Google** | oggi la mappa delle consegne usa OpenStreetMap. ⚠️ Google chiede un account di fatturazione con carta di credito anche per l'uso gratuito: va contro il vincolo costo zero, da decidere insieme |
| **Gestione degli ordini vicini** | consegne vicine tra loro da dare allo stesso driver: è l'idea C qui sotto. Le coordinate di ogni consegna sono già salvate dal 24/10/2026 |
| Altri punti | da indicare |

### Nuove idee con l'AI

| Idea | Cosa fa | Come, in breve | Prima di partire |
|---|---|---|---|
| A. **Chatbot per il cliente** con Groq | risponde a domande sul menu: "quali pizze sono senza lattosio?", "quale pizza ha la salsiccia?" | una chat nell'app; il server riceve la domanda, aggiunge il menu letto dal database e la manda a Groq, lo stesso servizio del chatbot del portfolio | ingredienti compilati dall'admin nella scheda Menu (dal 03/11/2026); limiti del piano gratuito di Groq da verificare |
| B. **Ordini sospetti** | se nella stessa giornata arrivano più ordini con lo stesso telefono o lo stesso nome, l'admin vede l'avviso "possibile ordine doppio" | il caso base (stesso telefono, stesso giorno) è un controllo semplice sul database, senza AI e senza costi; l'AI serve per i casi sfumati: "Mario Rossi" e "rossi mario", numeri con e senza +39 | decidere se l'avviso **segnala soltanto** (suggerito: due ordini della stessa famiglia possono essere voluti) o **blocca** l'ordine |
| C. **Consegne vicine allo stesso driver** | se più consegne sono vicine tra loro e in orari compatibili, suggerisce di darle al driver che va già in quella zona | l'indirizzo viene trasformato in coordinate (geocodifica) quando arriva l'ordine; si calcola la distanza tra le consegne della stessa fascia o di fasce vicine; nella tendina driver compare il suggerimento | cambia la regola di oggi "un driver, una consegna per fascia" (vedi sotto); servizio di geocodifica gratuito da scegliere |

```mermaid
sequenceDiagram
  actor C as Cliente
  participant P as App React
  participant S as Server Express
  participant D as Database Neon
  participant G as Groq
  C->>P: "Quali pizze sono senza lattosio?"
  P->>S: domanda
  S->>D: legge pizze, descrizioni, ingredienti, allergeni
  S->>G: domanda + menu + regola "rispondi solo dal menu"
  G-->>S: "Marinara..."
  S-->>P: risposta
  P-->>C: risposta + "per le allergie chiedi conferma al personale"
```

Note sulle idee:

- **Chiave di Groq**: va solo nelle impostazioni di Render, come `DATABASE_URL`; mai nell'app, perché tutto quello che sta nell'app è leggibile da chiunque.
- **Allergie**: il chatbot può sbagliare. Per lattosio, glutine e simili la risposta deve sempre invitare a chiedere conferma al personale. "Senza lattosio" si può già ricavare dagli allergeni (`server/db/schema.sql:15`); "con la salsiccia" richiede la colonna ingredienti (`server/db/schema.sql:16`), che dal 03/11/2026 l'admin compila dalla scheda Menu.
- **Costi e abusi**: serve un limite di domande per dispositivo, come nel portfolio, per non esaurire il piano gratuito.
- **Ordini sospetti**: valgono solo per ritiro e consegna, gli unici con nome e telefono.
- **Consegne vicine**: oggi ogni driver porta una sola consegna per fascia (`server/slots.js:24-57`, `server/index.js:487-524`). Raggruppando le consegne, un driver ne porta più di una nella stessa fascia, quindi va ripensato anche il conteggio dei posti per fascia. Gli indirizzi scritti male non si trovano sulla mappa: serve un controllo quando il cliente li inserisce. Il calcolo delle distanze non richiede AI; l'AI può aiutare a ordinare il giro quando le consegne sono tante.

## Decisioni

| # | Domanda | Decisione | Chi e quando |
|---|---|---|---|
| 1 | Pizze di esempio | 8 classiche con prezzi indicativi, scelte da me | scelta mia, 22/10/2026 |
| 2 | Schede vuote | nascoste finché non hanno piatti | 22/10/2026 |
| 3 | Tendina "Mangia sul posto / Ritira / Consegna" | gestita: il tipo finisce nell'ordine | 22/10/2026 |
| 4 | Nome "Wellness Pizza" | resta | 22/10/2026 |
| 5 | Dispositivi | PC, smartphone e tablet | 22/10/2026 |
| 6 | Git | commit diretti su `main` | 22/10/2026 |
| 7 | Hosting | app su GitHub Pages collegata al server su Render | 22/10/2026 |
| 8 | Dati per "Ritira" e "Consegna" | nome, telefono e orario da un elenco; per la consegna anche l'indirizzo | 22/10/2026 |
| 9 | Ordine "sul posto" da dispositivo non registrato | si scrive il numero del tavolo (confermato) | 22/10/2026 |
| 10 | Fasce orarie | ogni 15 minuti, solo oggi, preavviso 30 minuti; prima e ultima fascia per ogni giorno della settimana, scelte dall'admin (di base 19:00-23:00) | 22/10/2026 |
| 11 | Driver | l'admin assegna il driver su ogni consegna; ogni fascia accetta tante consegne quanti driver in servizio (prima era 1 fissa) | 22/10/2026 |
| 12 | Forno | 6 pizze per fascia, ritiri e consegne insieme; dal 24/10/2026 sostituita dalla 27 | 22/10/2026 |
| 13 | Sottosezioni admin | per ora solo Driver e Orari, oltre a Ordini e Tablet; il 24/10/2026 aggiunte Consegne e Ristorante, il 03/11/2026 Menu | 22/10/2026 |
| 14 | Stati dell'ordine | 4 stati: Nuovo, In preparazione, Pronto e l'ultimo con il nome del tipo (Servito, Ritirato, Consegnato) | utente, tra le opzioni proposte, 24/10/2026 |
| 15 | Cambio di stato | un pulsante "avanti" sulla card; dall'app non si torna indietro (più rapido in cucina, le correzioni si fanno con SQL) | utente, 24/10/2026 |
| 16 | Ordine della lista ordini | da completare in alto, dal più urgente; completati in fondo, i più recenti per primi | utente, 24/10/2026 |
| 17 | Suono per gli ordini nuovi | due note generate dal browser, senza file audio; suona anche tornando su Ordini da un'altra pagina; dopo un ricaricamento avviso "tocca la pagina" perché il browser blocca il suono | suono chiesto dall'utente; correzioni mie dopo la sua prova ("il suono funziona"), 24/10/2026 |
| 18 | Campo password | occhio e occhio sbarrato per mostrare o nascondere la password, su ogni campo password | utente, 24/10/2026 |
| 19 | Zona di consegna | raggio in km dalla pizzeria, in linea d'aria (scartati elenco di CAP e zona disegnata) | utente, 24/10/2026 |
| 20 | Costo di consegna | a fasce di distanza scelte dall'admin, da 1 a 6 (scartati costo fisso e gratis sopra una cifra) | utente, 24/10/2026 |
| 21 | Mappa delle consegne | nuova scheda admin "Consegne" con OpenStreetMap e la libreria Leaflet 1.9.4 (dipendenza nuova approvata); punti colorati per stato | utente, 24/10/2026; idea della mappa dell'utente |
| 22 | Suggerimenti degli indirizzi | Photon, gratuito e senza account. Scartati: Google (serve un account di fatturazione con carta), Nominatim (le sue regole vietano i suggerimenti mentre si scrive), Geoapify (serve un account, resta l'alternativa se Photon non basta) | utente, 24/10/2026 |
| 23 | Indirizzo valido | solo se scelto dai suggerimenti (servono le coordinate); se il suggerimento non ha il numero civico, campo "Numero civico" a parte | scelta mia, 24/10/2026 |
| 24 | Regole della consegna | ferma finché l'admin non salva l'indirizzo della pizzeria; minimo calcolato senza il costo di consegna; costo compreso nel totale; distanza arrotondata a 100 metri; il server ricalcola tutto | scelta mia, 24/10/2026 |
| 25 | Telefono | solo numeri italiani (cellulari 3xx, fissi 0xx, con o senza +39), errore sotto il campo; salvato con le sole cifre | utente, 24/10/2026 |
| 26 | Schermata "Grazie" | 6 secondi con fuochi d'artificio di pizze, pomodori, salame e mozzarelle disegnati (niente emoji), poi menu e campi vuoti; il tipo di ordine resta | utente, 24/10/2026 |
| 27 | Capacità della cucina | l'admin sceglie le pizze all'ora (di base 24). Ogni fascia di 15 minuti ne accetta un quarto; ogni ora dell'orologio le accetta tutte contando anche il tavolo. Gli ordini al tavolo contano ma non si bloccano mai | utente (pizze all'ora, tavolo non bloccato); traduzione in fasce e ore mia, 24/10/2026 |
| 28 | Limiti per cliente | pizze massime per ordine (10) solo per ritiro e consegna, perché un tavolo grande deve poter ordinare; ordini al giorno con lo stesso telefono (3). Scartati: pausa tra un ordine e l'altro dal tavolo (ai tavoli si aggiungono pizze dopo) e limite per indirizzo di rete (i tablet del locale lo condividono) | scelta mia su richiesta dell'utente ("scegli tu"), 24/10/2026 |
| 29 | Blocco del login admin | 5 password sbagliate dalla stessa rete, blocco di 15 minuti, ricordato nella memoria del server; numero di intermediari su Render in `TRUST_PROXY_HOPS`, da verificare online | utente (5 tentativi); dettagli miei, 24/10/2026 |
| 30 | Aspetto del locale | scheda admin "Ristorante": nome, colore, logo, foto delle pizze; il logo diventa l'icona della scheda del browser; il nome si vede come lo scrive l'admin | utente, 24/10/2026 |
| 31 | Colori | 8 tinte fisse leggibili con il testo bianco, niente colore libero | scelta mia, 24/10/2026 |
| 32 | Dove salvare le immagini | nel database Neon, rimpicciolite nel browser (foto 800 pixel JPEG, logo 256 pixel PNG), solo JPEG, PNG o WebP fino a 1 MB | utente (database); dimensioni e controlli miei, 24/10/2026 |
| 33 | Foto di partenza | 8 foto gratuite di Pexels scelte da me, caricate da sole su un database nuovo; l'admin le può cambiare | utente ("metto io foto gratuite"), 24/10/2026 |
| 34 | Icona e titolo di partenza | spicchio di pizza disegnato al posto del logo di React (tolto `favicon.ico`), titolo "Restaurant Manager", app installata "Ristorante" | scelta mia, 24/10/2026 |
| 35 | Test automatico | simula il server e controlla nome e colore del locale e il menu | scelta mia, 24/10/2026 |
| 36 | Commit del lavoro del 24/10/2026 pomeriggio | proposta iniziale: due commit, codice e documento; sostituita dalla decisione 43 | proposta mia, superata |
| 37 | Modo di lavorare | per ogni scelta di prodotto propongo opzioni con una consigliata e l'utente sceglie; poi procedo senza fermarmi; commit e push solo dopo la sua prova | utente, 24/10/2026 |
| 38 | Divisione degli ordini | tre sotto-schede dentro "Ordini": Cucina, Cassa, Rider; Cassa e Rider vedono solo ordini già pronti | utente (idea e nota sui pronti), 24/10/2026 |
| 39 | Cosa fa il cuoco | porta tutti gli ordini fino a Pronto; i tavoli pronti li segna anche Servito | utente, tra le opzioni proposte, 24/10/2026 |
| 40 | Scelta del driver | solo nella sotto-scheda Rider, sulle consegne pronte | utente, 24/10/2026 |
| 41 | Suono per sotto-scheda | Cucina per gli ordini nuovi; Cassa e Rider quando un loro ordine diventa pronto | utente, 24/10/2026 |
| 42 | Ricordo della sotto-scheda e "Completati oggi" | ogni dispositivo riapre l'ultima sotto-scheda; sotto gli ordini da lavorare quelli completati oggi, in grigio | scelta mia, 24/10/2026 |
| 43 | Commit del lavoro del 24/10/2026 pomeriggio | fatti 6 commit separati per funzione (piccole cose, telefono e Grazie, cucina e limiti, consegna, aspetto e foto, documento), ognuno controllato da solo con test e controllo del codice | utente ("più commit separati per features"), 24/10/2026 |
| 44 | Eliminare un piatto già ordinato | spunta "Visibile nel menu dei clienti" per nasconderlo; "Elimina piatto" solo per i piatti mai ordinati, altrimenti un messaggio invita a nasconderlo | utente, tra le opzioni proposte, 03/11/2026 |
| 45 | Categorie | gestibili dall'admin: aggiungere, rinominare, cambiare l'ordine delle schede, eliminare solo se vuote | utente, tra le opzioni proposte, 03/11/2026 |
| 46 | Allergeni | caselle dei 14 allergeni di legge invece del testo libero; nomi brevi ("Glutine" per i cereali con glutine, "Latte" al posto di "Lattosio" del menu di partenza) | utente (caselle); nomi brevi miei, 03/11/2026 |
| 47 | Ingredienti | campo a parte, separato da virgole, visibile al cliente in "Maggiori info" | utente, tra le opzioni proposte, 03/11/2026 |
| 48 | Foto dei piatti | spostate dalla scheda Ristorante al form del piatto, inviate con "Salva" | utente ("sposta pure le foto"), 03/11/2026 |
| 49 | Regole di categorie e piatti | categoria 2-40 caratteri con nome unico; piatto 2-60 caratteri con nome unico nella categoria; prezzo da 0,10 a 500 euro; descrizione fino a 300 e ingredienti fino a 500 caratteri; eliminazione del piatto con conferma in due tocchi | scelta mia, 03/11/2026 |
| 50 | Nome e posto della scheda | "Menu", subito dopo "Ordini"; nei testi "piatto" invece di "pizza", perché una categoria può contenere altro | scelta mia, 03/11/2026 |
| 51 | Cosa fare dell'analisi del 03/11/2026 | fare subito telefono e info del locale, annullamento, pagamento, chiusure e preavviso, incassi, rotellina admin, icone e README; il resto in "Sviluppi futuri" di questo documento | utente, 03/11/2026 |
| 52 | Telefono, indirizzo, orari e chiusure | scheda admin a parte, "Locale", per le informazioni fisse di ogni pizzeria che usa il sito; l'indirizzo esce da Consegne, gli orari da "Orari", che diventa "Cucina" | utente (scheda a parte), tra le opzioni proposte per la disposizione, 03/11/2026 |
| 53 | Dove il cliente vede le informazioni | finestra "Info" accanto al nome del locale e numero nei messaggi "chiama la pizzeria" | utente, tra le opzioni proposte, 03/11/2026 |
| 54 | Pagamento | il cliente sceglie contanti o carta per ritiro e consegna tra quelli attivati dall'admin; scelta sulla card; al tavolo in cassa; niente pagamento online | utente, tra le opzioni proposte, 03/11/2026 |
| 55 | Annullamento | fino a Pronto, con conferma, libera il posto e il limite per telefono, non conta negli incassi, non si ripristina | utente, tra le opzioni proposte, 03/11/2026 |
| 56 | Chiusure | periodi dal-al con motivo facoltativo, mostrati al cliente; valgono solo per ritiro e consegna | utente (periodi con motivo); solo ritiro e consegna scelta mia, come gli orari, 03/11/2026 |
| 57 | Incassi | scheda per giorno: incassato, da incassare, annullati, per tipo e per pagamento, con gli ordini del giorno; senza ricerca | utente, tra le opzioni proposte, 03/11/2026 |
| 58 | Rotellina admin | visibile solo dove l'admin ha fatto il login; si entra con `/#/Admin` | utente, tra le opzioni proposte, 03/11/2026 |
| 59 | Dettagli | pagamenti accettati nella scheda Locale; preavviso da 0 a 240 minuti nella scheda Cucina; motivo fino a 60 caratteri; ordine delle schede Ordini, Menu, Incassi, Consegne, Driver, Cucina, Tablet, Ristorante, Locale; README in inglese come quello del portfolio | scelta mia, 03/11/2026 |
| 60 | Stato dell'ordine per il cliente | riquadro in cima al menu, sullo stesso dispositivo che ha ordinato (scartata la pagina con un link) | utente, tra le opzioni proposte, 28/12/2026 |
| 61 | Cosa vedono cuoco, cassa e rider | solo la loro parte degli Ordini (scartati: Incassi anche alla cassa, tutti gli ordini a tutti) | utente, tra le opzioni proposte, 28/12/2026 |
| 62 | Accesso del rider | uno solo per tutti, vede tutte le consegne pronte (scartato un accesso per ogni driver) | utente, tra le opzioni proposte, 28/12/2026 |
| 63 | Aggiunte dei piatti | un elenco per categoria, con il prezzo in più o in meno (scartato l'elenco per ogni piatto) | utente, tra le opzioni proposte, 28/12/2026 |
| 64 | Note sull'ordine | una per ordine, 200 caratteri, per tutti i tipi di ordine | scelta mia, 28/12/2026 |
| 65 | Cambio password | solo per l'admin; le password del personale le cambia l'admin dalla scheda Accessi | scelta mia, 28/12/2026 |
| 66 | Conto delle password sbagliate | lo azzera solo l'ingresso dell'admin | scelta mia, 28/12/2026 |
| 67 | Limiti di aggiunte e accessi | quelli della tabella "Regole delle nuove funzioni" | scelta mia, 28/12/2026 |

## Fonti (verificate il 22/10/2026 e il 24/10/2026)

- [GitHub Pages, limiti d'uso](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits) e [workflow personalizzati](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages)
- [GitHub Actions gratis per repository pubblici](https://docs.github.com/en/billing/concepts/product-billing/github-actions)
- [Render, piano gratuito](https://render.com/docs/free), [Root Directory](https://render.com/docs/monorepo-support) e [versione di Node](https://render.com/docs/node-version)
- [Neon, prezzi e piano gratuito](https://neon.com/pricing)
- [Create React App, pubblicazione](https://create-react-app.dev/docs/deployment/) e [variabili d'ambiente](https://create-react-app.dev/docs/adding-custom-environment-variables/)
- [React Router, HashRouter](https://reactrouter.com/6.30.1/router-components/hash-router)
- [Photon, condizioni d'uso del servizio pubblico](https://photon.komoot.io/) e [progetto](https://github.com/komoot/photon)
- [Nominatim, regole d'uso](https://operations.osmfoundation.org/policies/nominatim/): vieta i suggerimenti mentre si scrive, per questo non è stato usato
- [OpenStreetMap, regole per le immagini della mappa](https://operations.osmfoundation.org/policies/tiles/)
- [Google Maps Platform, account di fatturazione obbligatorio](https://developers.google.com/maps/get-started) e [Geoapify, prezzi](https://geoapify.com/pricing)
- [Render, indirizzo del visitatore e intermediari](https://community.render.com/t/what-number-of-proxies-sit-in-front-of-an-express-app-deployed-on-render/35981) e [Express dietro intermediari](https://expressjs.com/en/guide/behind-proxies)
- [Pexels, licenza](https://www.pexels.com/license/). Foto di partenza: [Margherita](https://www.pexels.com/photo/hand-holding-pizza-17536352/), [Marinara](https://www.pexels.com/photo/photo-of-margherita-pizza-14590497/), [Diavola](https://www.pexels.com/photo/delicious-pepperoni-pizza-in-restaurant-setting-32260165/), [Capricciosa](https://www.pexels.com/photo/pepperoni-pizza-803290/), [Quattro Formaggi](https://www.pexels.com/photo/four-cheese-pizza-cut-in-slices-27692665/), [Prosciutto e Funghi](https://www.pexels.com/photo/pizza-on-wooden-surface-6147834/), [Bufalina](https://www.pexels.com/photo/italian-style-pizza-13814644/), [Ortolana](https://www.pexels.com/photo/pizza-with-vegetables-and-spices-1527602/)
- [Leaflet 1.9.4](https://leafletjs.com/), licenza BSD-2-Clause
