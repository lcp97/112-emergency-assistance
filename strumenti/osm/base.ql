[out:json][timeout:60];
(way[highway~"^(motorway|trunk|primary)$"](45.13,7.80,46.35,8.86);
 way[highway=secondary][ref](45.13,7.80,46.35,8.86););
out tags geom;
