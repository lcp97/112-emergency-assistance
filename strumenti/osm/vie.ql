[out:json][timeout:90];
relation["ISO3166-2"~"^IT-(NO|VC|BI|VB)$"][admin_level=6];map_to_area->.p;
rel(area.p)[boundary=administrative][admin_level=8][name~"^(Novara|Vercelli|Biella|Verbania|Domodossola|Omegna|Borgomanero|Arona|Trecate|Galliate|Oleggio|Borgosesia|Gattinara|Santhià|Cossato|Varallo|Orta San Giulio|Stresa|Trino|Romagnano Sesia|Serravalle Sesia|Quarona)$"]->.c;
.c out tags center;
foreach.c->.x(
  .x map_to_area->.a;
  .x out ids;
  (way(area.a)[highway][name][highway!~"^(proposed|construction|bus_stop|platform)$"];way(area.a)[place=square][name];);
  out tags center qt;
);
