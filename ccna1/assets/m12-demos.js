(()=>{
'use strict';
const blue='#2563eb', teal='#087f85', purple='#7c3aed', orange='#b45309', gray='#64748b';
const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
const txt=(x,y,t,size=16,color='currentColor')=>'<text x="'+x+'" y="'+y+'" text-anchor="middle" fill="'+color+'" font-size="'+size+'">'+t+'</text>';
const box=(x,y,w,t,c=blue,h=44)=>'<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="7" fill="'+c+'"/>'+txt(x+w/2,y+h/2+5,t,15,'white');
const row=(values,y,colors=[],width=70)=>values.map((v,i)=>box((760-values.length*width)/2+i*width+3,y,width-6,v,colors[i]||blue)).join('');
const line=(x,y,X,Y,c=gray)=>'<path d="M'+x+' '+y+' L'+X+' '+Y+'" stroke="'+c+'" stroke-width="3" fill="none"/>';
const packet=(x,y,X,Y)=>reduced?'<circle cx="'+X+'" cy="'+Y+'" r="7" fill="'+orange+'"/>':'<circle r="7" fill="'+orange+'"><animateMotion dur="1.5s" repeatCount="indefinite" path="M'+x+' '+y+' L'+X+' '+Y+'"/></circle>';
const arrow=(x,y,X,Y)=>line(x,y,X,Y,teal)+packet(x,y,X,Y);
const step=(title,desc,draw)=>({title,desc,draw});
const network=(labels,active)=>{const xs=labels.map((_,i)=>90+i*580/(labels.length-1));return xs.slice(1).map((x,i)=>line(xs[i],110,x,110)).join('')+labels.map((l,i)=>box(xs[i]-78,88,156,l,active.includes(i)?teal:gray)).join('')};
const eui=(mac)=>{const a=mac.split(':'), b=[...a.slice(0,3),'ff','fe',...a.slice(3)], c=[...b];c[0]=(parseInt(c[0],16)^2).toString(16).padStart(2,'0');const g=[0,2,4,6].map(i=>c[i]+c[i+1]);const full=['fe80','0000','0000','0000',...g];let best=0,len=0;for(let i=0;i<8;){if(full[i]!=='0000'){i++;continue}let j=i;while(j<8&&full[j]==='0000')j++;if(j-i>len){best=i;len=j-i}i=j}const short=full.map(v=>parseInt(v,16).toString(16));const lla=short.slice(0,best).join(':')+'::'+short.slice(best+len).join(':');return [
step('Séparer la MAC','Six octets de 8 bits : deux blocs de 24 bits.',()=>row(a,55,[blue,blue,blue,teal,teal,teal])+txt(380,140,'24 bits + 24 bits = 48 bits')),
step('Insérer FF:FE','Deux octets supplémentaires portent la longueur à 64 bits.',()=>row(b,55,[blue,blue,blue,orange,orange,teal,teal,teal])+txt(380,140,'48 + 16 = 64 bits')),
step('Inverser le bit U/L','XOR 02 : seul le deuxième bit de poids faible change.',()=>row(parseInt(b[0],16).toString(2).padStart(8,'0').split(''),25,[blue,blue,blue,blue,blue,blue,orange,blue],52)+txt(380,100,'XOR 00000010')+row(parseInt(c[0],16).toString(2).padStart(8,'0').split(''),120,[blue,blue,blue,blue,blue,blue,orange,blue],52)+txt(380,198,b[0]+' → '+c[0])),
step('Regrouper en hextets','Chaque paire d’octets forme un groupe de 16 bits.',()=>row(c,22,[orange,blue,blue,orange,orange,teal,teal,teal])+txt(380,100,'↓  Regroupement par deux')+row(g,125,[teal,teal,teal,teal],125)),
step('Ajouter le préfixe local','Les 64 premiers bits sont fe80:0000:0000:0000 ; les suivants constituent l’identifiant.',()=>row(full,40,[purple,purple,purple,purple,teal,teal,teal,teal],87)+txt(380,120,'Préfixe /64 + identifiant /64')+box(60,145,640,lla,teal))
]};
const demos={
structure:()=>[
step('IPv4 : 32 bits','Quatre octets, chacun de 8 bits. 2³² combinaisons théoriques.',()=>row(['8','8','8','8'],55,Array(4).fill(gray))+txt(380,140,'4 × 8 = 32 bits')),
step('IPv6 : 128 bits','Seize octets, regroupés en huit hextets.',()=>row(Array(8).fill('16 bits'),55,[],90)+txt(380,140,'8 × 16 = 128 bits')),
step('Comparer les capacités','La longueur quadruple, mais le nombre de combinaisons est multiplié par 2⁹⁶.',()=>box(60,30,640,'IPv4 : 2³² ≈ 4,29 milliards',gray)+box(60,100,640,'IPv6 : 2¹²⁸ ≈ 3,4 × 10³⁸',teal))],
traffic:()=>['Unicast','Multicast','Anycast','Broadcast IPv4 uniquement'].map((t,i)=>step(t,['Un seul destinataire précis.','Toutes les interfaces membres du groupe.','Une seule instance parmi celles qui partagent une adresse, selon le routage.','IPv6 ne définit pas de broadcast IP.'][i],()=>{const targets=[[1],[0,2],[0],[0,1,2,3]][i];return box(302,15,156,'Émetteur')+[0,1,2,3].map(j=>{const x=105+j*183;return (targets.includes(j)?arrow(380,60,x,145):line(380,60,x,145))+box(x-68,145,136,'PC '+(j+1),targets.includes(j)?teal:gray)}).join('')+ (i===2?txt(380,217,'Instances : même adresse anycast'): '')})),
scope:()=>[
step('Adresse de liaison locale','La LLA fe80::25 permet les échanges sur le lien, sans routage inter-réseaux.',()=>box(25,75,170,'Poste IPv6')+arrow(195,97,270,97)+box(270,75,465,'LLA : fe80::25',purple)),
step('Adresse globale','Une GUA permet le routage global si le préfixe et les règles réseau le permettent.',()=>box(25,75,170,'Poste IPv6')+line(195,97,270,47)+box(270,25,465,'GUA : 2001:db8:abcd:12::25',teal)+box(270,100,465,'LLA : fe80::25',purple)),
step('Adresse locale unique','Une ULA facultative peut servir aux réseaux internes routés.',()=>box(25,85,170,'Poste IPv6')+[ ['GUA : 2001:db8:abcd:12::25',teal],['LLA : fe80::25',purple],['ULA : fd12:3456:789a::25',gray]].map(([v,c],i)=>line(195,107,270,37+i*66)+box(270,15+i*66,465,v,c)).join(''))],
eui,
ndp:()=>[
step('Identifier le voisin','Le poste veut joindre 2001:db8::1234:5678 sur son lien.',()=>network(['Poste','Voisin cible'],[0])+txt(380,45,'Cible : 2001:db8::1234:5678')),
step('Calculer le multicast','Les 24 derniers bits 34:5678 donnent ff02::1:ff34:5678.',()=>row(['ff02','0000','0000','0000','0000','0001','ff34','5678'],55,[purple,purple,purple,purple,purple,purple,teal,teal],88)+txt(380,145,'MAC multicast : 33:33:ff:34:56:78')),
step('Envoyer NS (type 135)','La sollicitation atteint le groupe multicast ; le champ Target Address identifie la cible.',()=>network(['Poste','Voisin cible'],[0,1])+arrow(170,70,590,70)+txt(380,45,'NS → ff02::1:ff34:5678')),
step('Recevoir NA (type 136)','Le voisin répond normalement en unicast avec son adresse de liaison.',()=>network(['Poste','Voisin cible'],[0,1])+arrow(590,70,170,70)+txt(380,45,'NA → poste')),
step('Alimenter le cache','Le poste peut désormais construire la trame Ethernet destinée au voisin.',()=>network(['Poste','Voisin cible'],[0,1])+arrow(170,70,590,70)+txt(380,45,'Paquet IPv6 dans une trame Ethernet'))],
subnets:()=>[
step('Préfixe attribué','L’entreprise reçoit 2001:db8:abcd::/48 (documentation).',()=>box(150,45,460,'2001:db8:abcd::/48',blue)+txt(380,140,'48 bits fixes')),
step('Réserver le Subnet ID','64 − 48 = 16 bits pour identifier les sous-réseaux.',()=>box(20,50,270,'Préfixe : 48 bits')+box(295,50,145,'ID : 16 bits',purple)+box(445,50,295,'Interface : 64 bits',teal)+txt(380,140,'2¹⁶ = 65 536 réseaux /64')),
step('Attribuer les réseaux','Quatre LAN distincts, chacun avec son propre /64.',()=>box(220,15,320,'2001:db8:abcd::/48')+['Administration','Utilisateurs','Serveurs','Invités'].map((s,i)=>{const x=95+i*190;return line(380,59,x,110)+box(x-85,110,170,s,teal)+txt(x,180,':'+(i+1)+'::/64')}).join('')),
step('Adresser les interfaces','Chaque LAN /64 dispose de 64 bits d’identifiant d’interface.',()=>box(45,40,330,'2001:db8:abcd:1',blue)+box(380,40,335,'0000:0000:0000:0010',teal)+txt(380,135,'2⁶⁴ combinaisons par /64'))],
interlan:()=>[
step('Comparer les réseaux','PC A : 2001:db8:cafe:1::10 ; PC B : 2001:db8:cafe:2::10.',()=>network(['PC A / LAN 1','Routeur R1','PC B / LAN 2'],[0])+txt(380,45,'Destination hors du lien local')),
step('Joindre la passerelle','PC A résout la MAC du prochain saut fe80::1 via NDP.',()=>network(['PC A','Routeur R1','PC B'],[0,1])+arrow(170,70,300,70)+txt(235,45,'Trame 1')),
step('Router le paquet','R1 sélectionne le réseau connecté /64 et décrémente Hop Limit.',()=>network(['PC A','Routeur R1','PC B'],[1])+txt(380,45,'Recherche : 2001:db8:cafe:2::/64')),
step('Transmettre sur le second LAN','R1 résout le voisin puis construit une nouvelle trame. Les adresses IPv6 source et destination restent inchangées.',()=>network(['PC A','Routeur R1','PC B'],[1,2])+arrow(460,70,590,70)+txt(525,45,'Trame 2')),
step('Retour','PC B répond via sa passerelle. Les deux sens doivent disposer d’un chemin.',()=>network(['PC A','Routeur R1','PC B'],[0,1,2])+arrow(590,70,460,70)+arrow(300,70,170,70))],
rsra:()=>[
step('Démarrage','Le poste possède une LLA et recherche un routeur.',()=>network(['Poste','Routeur'],[0])+txt(380,45,'fe80::25')),
step('RS : sollicitation','ICMPv6 type 133, destination habituelle ff02::2.',()=>network(['Poste','Routeur'],[0,1])+arrow(170,70,590,70)+txt(380,45,'RS · type 133')),
step('RA : annonce','ICMPv6 type 134 : préfixe, durée de vie du routeur, indicateurs.',()=>network(['Poste','Routeur'],[0,1])+arrow(590,70,170,70)+txt(380,45,'RA · type 134')),
step('Configurer le poste','SLAAC si A est actif ; passerelle si durée de vie positive ; DHCPv6 selon les indicateurs et la politique.',()=>box(40,25,680,'Préfixe 2001:db8:cafe:1::/64',blue)+box(40,90,680,'Passerelle fe80::1',teal))],
transition:(mode)=>{
const packetView=(title,src,dst,color,extra='')=>box(35,145,690,title,color,35)+txt(380,202,'Source : '+src,15)+txt(380,225,'Destination : '+dst,15)+txt(380,248,extra,13);
const topo=(labels,active,from,to)=>{const xs=labels.map((_,i)=>90+i*580/(labels.length-1));return network(labels,active)+(from!==undefined?arrow(xs[from],65,xs[to],65):'');};
const ds=['PC double pile','Serveur double pile'];
const tunnel=['LAN IPv6','R1','R2','LAN IPv6'];
const nat=['Client IPv6','NAT64','Serveur IPv4'];
if(mode==='dual')return [
step('Deux familles d’adresses','Le PC possède 192.0.2.10 et 2001:db8:1::10. Le serveur possède 198.51.100.20 et 2001:db8:2::20. Les deux réseaux sont routables dans cet exemple.',()=>box(15,15,350,'PC : double pile',blue)+box(395,15,350,'Serveur : double pile',teal)+txt(190,85,'192.0.2.10')+txt(570,85,'198.51.100.20')+txt(190,115,'2001:db8:1::10')+txt(570,115,'2001:db8:2::20')),
step('Résolution DNS','Le nom web.example possède un enregistrement A (IPv4) et AAAA (IPv6). Le client choisit une famille selon sa politique et la connectivité.',()=>box(170,15,420,'DNS : web.example',purple)+box(20,85,350,'A : 198.51.100.20',blue)+box(390,85,350,'AAAA : 2001:db8:2::20',teal)),
step('Communication native IPv6','Si IPv6 est choisi, le client construit directement un paquet IPv6. Aucun en-tête IPv4 ni traduction.',()=>topo(ds,[0,1],0,1)+packetView('En-tête IPv6 + TCP + données','2001:db8:1::10','2001:db8:2::20',teal)),
step('Communication native IPv4','Si IPv4 est choisi, le client construit un autre paquet, cette fois IPv4. Il ne convertit pas le paquet IPv6 précédent.',()=>topo(ds,[0,1],0,1)+packetView('En-tête IPv4 + TCP + données','192.0.2.10','198.51.100.20',blue)),
step('Bilan','Deux piles indépendantes : aucune encapsulation et aucune traduction ne sont nécessaires dans ce scénario.',()=>box(45,35,670,'IPv4 → IPv4',blue)+box(45,105,670,'IPv6 → IPv6',teal))];
if(mode==='tunnel')return [
step('Deux îlots IPv6 séparés','PC A (2001:db8:1::10) veut joindre PC B (2001:db8:2::20). Entre R1 et R2, le réseau ne transporte que de l’IPv4.',()=>topo(tunnel,[0,3])+txt(380,40,'Cœur IPv4 : R1 192.0.2.1 / R2 198.51.100.2',15)),
step('Paquet IPv6 initial','PC A envoie un paquet IPv6 à R1. Les adresses de bout en bout sont celles des deux PC.',()=>topo(tunnel,[0,1],0,1)+packetView('Paquet IPv6','2001:db8:1::10','2001:db8:2::20',teal)),
step('Encapsulation par R1','R1 ajoute un en-tête IPv4 externe (protocole 41 pour ce tunnel IPv6-in-IPv4). Le paquet IPv6 devient la charge utile du paquet IPv4.',()=>'<rect x="25" y="15" width="710" height="205" rx="10" fill="'+blue+'" fill-opacity=".12" stroke="'+blue+'" stroke-width="2"/>'+txt(380,40,'En-tête externe IPv4 : 192.0.2.1 → 198.51.100.2',16)+txt(380,65,'Protocole 41 : IPv6 encapsulé',14)+box(65,85,630,'En-tête interne IPv6 + données',teal)+txt(380,155,'Source interne : 2001:db8:1::10')+txt(380,185,'Destination interne : 2001:db8:2::20')),
step('Traversée du cœur IPv4','Les routeurs intermédiaires acheminent selon la destination IPv4 externe. Ils n’ont pas besoin de connaître les préfixes IPv6 internes.',()=>topo(tunnel,[1,2],1,2)+box(45,140,670,'IPv4 externe [ IPv6 interne [ données ] ]',blue)+txt(380,205,'Destination de tunnel : 198.51.100.2')),
step('Désencapsulation par R2','R2 retire l’en-tête externe IPv4, puis route le paquet IPv6 vers PC B. Les adresses IPv6 restent celles des PC ; Hop Limit peut évoluer lors du routage.',()=>topo(tunnel,[2,3],2,3)+packetView('Paquet IPv6 récupéré','2001:db8:1::10','2001:db8:2::20',teal)),
step('Bilan','Le retour utilise le tunnel dans le sens inverse. L’enveloppe IPv4 existe seulement entre R1 et R2 : les protocoles ne sont pas traduits.',()=>box(30,25,700,'IPv6 → IPv4 [ IPv6 ] → IPv6',teal)+txt(380,115,'Ajouter une enveloppe → transporter → retirer'))];
return [
step('Client IPv6, serveur IPv4','Le client 2001:db8:1::10 ne possède pas IPv4. Le serveur web.example possède seulement 192.0.2.33. Une passerelle NAT64 avec DNS64 permet l’accès.',()=>topo(nat,[0,2])+txt(380,40,'Deux familles incompatibles sans traduction')),
step('DNS64 synthétise une adresse','Le DNS trouve uniquement A = 192.0.2.33. Avec le préfixe 64:ff9b::/96, DNS64 synthétise AAAA = 64:ff9b::c000:221 (c0 00 02 21 en hexadécimal).',()=>box(40,15,680,'A : 192.0.2.33',blue)+row(['c0','00','02','21'],75,[],85)+box(40,140,680,'AAAA synthétique : 64:ff9b::c000:221',teal)),
step('Envoi du paquet IPv6','Le client ouvre une connexion TCP depuis le port 51514 vers le port 443 de l’adresse synthétique. Le routage dirige le préfixe NAT64 vers la passerelle.',()=>topo(nat,[0,1],0,1)+packetView('IPv6 + TCP','2001:db8:1::10 : port 51514','64:ff9b::c000:221 : port 443',teal)),
step('Traduction IPv6 vers IPv4','NAT64 extrait 192.0.2.33 de la destination, choisit une adresse IPv4 de son pool (198.51.100.64) et un port disponible (40001). Il crée un en-tête IPv4, adapte les champs et contrôles nécessaires, et mémorise la correspondance.',()=>box(25,10,710,'Avant : IPv6 / TCP 51514 → 443',teal)+txt(380,78,'↓  Remplacement de l’en-tête IP + état de traduction')+box(25,90,710,'Après : IPv4 / TCP 40001 → 443',blue)+txt(380,160,'2001:db8:1::10 : 51514  ↔  198.51.100.64 : 40001',15)+txt(380,195,'Destination IPv4 : 192.0.2.33 : 443',15)),
step('Le serveur reçoit IPv4','Le serveur voit une connexion IPv4 provenant de 198.51.100.64:40001. Il ne reçoit pas de paquet IPv6 encapsulé.',()=>topo(nat,[1,2],1,2)+packetView('IPv4 + TCP','198.51.100.64 : port 40001','192.0.2.33 : port 443',blue)),
step('Retour IPv4','Le serveur répond vers l’adresse et le port IPv4 de la passerelle. NAT64 retrouve l’état correspondant.',()=>topo(nat,[1,2],2,1)+packetView('Réponse IPv4','192.0.2.33 : port 443','198.51.100.64 : port 40001',blue)),
step('Retour traduit en IPv6','NAT64 reconstruit un paquet IPv6 avec la source synthétique et la destination originale du client. Les données applicatives sont transmises sans traduction de leur contenu dans cet exemple HTTPS.',()=>topo(nat,[0,1],1,0)+packetView('Réponse IPv6','64:ff9b::c000:221 : port 443','2001:db8:1::10 : port 51514',teal)),
step('Bilan','NAT64 traduit les en-têtes et maintient ici une correspondance d’adresses et de ports. DNS64 aide à découvrir la destination ; ce n’est pas un tunnel.',()=>box(35,25,690,'IPv6 → traduction NAT64 → IPv4',purple)+txt(380,110,'Retour : IPv4 → traduction inverse → IPv6'))];
},
compression:()=>[
step('Adresse complète','Huit hextets de quatre chiffres.',()=>row(['2001','0db8','cafe','0001','0000','0000','0000','0c30'],55,[],88)),
step('Supprimer les zéros initiaux','Ne supprimer que les zéros à gauche de chaque hextet.',()=>row(['2001','db8','cafe','1','0','0','0','c30'],55,[],88)),
step('Compresser la suite nulle','Une seule occurrence de :: remplace les trois hextets nuls.',()=>row(['2001','db8','cafe','1','::','c30'],55,[blue,blue,blue,blue,purple,blue],110)+txt(380,145,'2001:db8:cafe:1::c30'))]
};
function init(root){
 const kind=root.dataset.v6Demo, factory=demos[kind];if(!factory)return;
 const q=s=>root.querySelector(s);let i=0,timer=null,steps=[];
 const mac=q('[data-mac]'), mode=q('[data-transition-mode]');const svg=q('svg'), title=q('[data-step]'),desc=q('[data-desc]'),prev=q('[data-prev]'),next=q('[data-next]'),play=q('[data-play]');
 function stop(){if(timer!==null)clearInterval(timer);timer=null;play.textContent='Lecture automatique';}
 function draw(){const s=steps[i];if(!s)return;title.textContent='Étape '+(i+1)+' / '+steps.length+' — '+s.title;desc.textContent=s.desc;svg.innerHTML='<title>'+s.title+'</title>'+s.draw();prev.disabled=i===0;next.disabled=i===steps.length-1;q('progress').max=steps.length;q('progress').value=i+1;if(i===steps.length-1)stop();}
 function refresh(){stop();i=0;const v=mac?mac.value.trim().toLowerCase():'';if(mac&&!/^(?:[0-9a-f]{2}:){5}[0-9a-f]{2}$/.test(v)){mac.setAttribute('aria-invalid','true');steps=[];title.textContent='MAC invalide';desc.textContent='Saisir six octets hexadécimaux séparés par des deux-points.';svg.innerHTML='';prev.disabled=next.disabled=play.disabled=true;q('progress').value=0;return;}if(mac)mac.setAttribute('aria-invalid','false');play.disabled=false;steps=factory(mode?mode.value:v);draw();}
 prev.onclick=()=>{stop();if(i>0)i--;draw();};next.onclick=()=>{stop();if(i<steps.length-1)i++;draw();};q('[data-reset]').onclick=()=>refresh();play.onclick=()=>{if(!steps.length)return;if(timer!==null){stop();return;}if(i===steps.length-1){i=0;draw();}play.textContent='Pause';timer=setInterval(()=>{if(i<steps.length-1){i++;draw();}else stop();},3500);};if(mac)mac.addEventListener('input',refresh);if(mode)mode.addEventListener('change',refresh);refresh();
}
function boot(){document.querySelectorAll('[data-v6-demo]').forEach(init)}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot);else boot();
})();