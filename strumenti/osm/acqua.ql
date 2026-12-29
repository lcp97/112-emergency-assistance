[out:json][timeout:60];
(relation[natural=water][name~"^(Lago Maggiore|Lago d'Orta|Lago di Mergozzo|Lago di Viverone)"](45.13,7.80,46.35,8.86);
 way[natural=water][name~"^(Lago d'Orta|Lago di Mergozzo|Lago di Viverone)"](45.13,7.80,46.35,8.86);
 way[waterway=river][name~"^(Sesia|Fiume Sesia|Ticino|Fiume Ticino|Toce|Fiume Toce|Cervo|Torrente Cervo|Agogna|Torrente Agogna)$"](45.13,7.80,46.35,8.86););
out geom;
relation["ISO3166-2"~"^IT-(NO|VC|BI|VB)$"][admin_level=6];
out geom;
