export interface ProvinciaMeta {
  readonly codigo: string;
  readonly provincia: string;
  readonly comunidadAutonoma: string;
}

export const PROVINCIAS_INE: Readonly<Record<string, ProvinciaMeta>> = {
  '01': { codigo: '01', provincia: 'Araba/Álava', comunidadAutonoma: 'País Vasco' },
  '02': { codigo: '02', provincia: 'Albacete', comunidadAutonoma: 'Castilla-La Mancha' },
  '03': { codigo: '03', provincia: 'Alicante/Alacant', comunidadAutonoma: 'Comunitat Valenciana' },
  '04': { codigo: '04', provincia: 'Almería', comunidadAutonoma: 'Andalucía' },
  '05': { codigo: '05', provincia: 'Ávila', comunidadAutonoma: 'Castilla y León' },
  '06': { codigo: '06', provincia: 'Badajoz', comunidadAutonoma: 'Extremadura' },
  '07': { codigo: '07', provincia: 'Illes Balears', comunidadAutonoma: 'Illes Balears' },
  '08': { codigo: '08', provincia: 'Barcelona', comunidadAutonoma: 'Cataluña' },
  '09': { codigo: '09', provincia: 'Burgos', comunidadAutonoma: 'Castilla y León' },
  '10': { codigo: '10', provincia: 'Cáceres', comunidadAutonoma: 'Extremadura' },
  '11': { codigo: '11', provincia: 'Cádiz', comunidadAutonoma: 'Andalucía' },
  '12': { codigo: '12', provincia: 'Castellón/Castelló', comunidadAutonoma: 'Comunitat Valenciana' },
  '13': { codigo: '13', provincia: 'Ciudad Real', comunidadAutonoma: 'Castilla-La Mancha' },
  '14': { codigo: '14', provincia: 'Córdoba', comunidadAutonoma: 'Andalucía' },
  '15': { codigo: '15', provincia: 'Coruña, A', comunidadAutonoma: 'Galicia' },
  '16': { codigo: '16', provincia: 'Cuenca', comunidadAutonoma: 'Castilla-La Mancha' },
  '17': { codigo: '17', provincia: 'Girona', comunidadAutonoma: 'Cataluña' },
  '18': { codigo: '18', provincia: 'Granada', comunidadAutonoma: 'Andalucía' },
  '19': { codigo: '19', provincia: 'Guadalajara', comunidadAutonoma: 'Castilla-La Mancha' },
  '20': { codigo: '20', provincia: 'Gipuzkoa', comunidadAutonoma: 'País Vasco' },
  '21': { codigo: '21', provincia: 'Huelva', comunidadAutonoma: 'Andalucía' },
  '22': { codigo: '22', provincia: 'Huesca', comunidadAutonoma: 'Aragón' },
  '23': { codigo: '23', provincia: 'Jaén', comunidadAutonoma: 'Andalucía' },
  '24': { codigo: '24', provincia: 'León', comunidadAutonoma: 'Castilla y León' },
  '25': { codigo: '25', provincia: 'Lleida', comunidadAutonoma: 'Cataluña' },
  '26': { codigo: '26', provincia: 'Rioja, La', comunidadAutonoma: 'La Rioja' },
  '27': { codigo: '27', provincia: 'Lugo', comunidadAutonoma: 'Galicia' },
  '28': { codigo: '28', provincia: 'Madrid', comunidadAutonoma: 'Comunidad de Madrid' },
  '29': { codigo: '29', provincia: 'Málaga', comunidadAutonoma: 'Andalucía' },
  '30': { codigo: '30', provincia: 'Murcia', comunidadAutonoma: 'Región de Murcia' },
  '31': { codigo: '31', provincia: 'Navarra', comunidadAutonoma: 'Comunidad Foral de Navarra' },
  '32': { codigo: '32', provincia: 'Ourense', comunidadAutonoma: 'Galicia' },
  '33': { codigo: '33', provincia: 'Asturias', comunidadAutonoma: 'Principado de Asturias' },
  '34': { codigo: '34', provincia: 'Palencia', comunidadAutonoma: 'Castilla y León' },
  '35': { codigo: '35', provincia: 'Palmas, Las', comunidadAutonoma: 'Canarias' },
  '36': { codigo: '36', provincia: 'Pontevedra', comunidadAutonoma: 'Galicia' },
  '37': { codigo: '37', provincia: 'Salamanca', comunidadAutonoma: 'Castilla y León' },
  '38': { codigo: '38', provincia: 'Santa Cruz de Tenerife', comunidadAutonoma: 'Canarias' },
  '39': { codigo: '39', provincia: 'Cantabria', comunidadAutonoma: 'Cantabria' },
  '40': { codigo: '40', provincia: 'Segovia', comunidadAutonoma: 'Castilla y León' },
  '41': { codigo: '41', provincia: 'Sevilla', comunidadAutonoma: 'Andalucía' },
  '42': { codigo: '42', provincia: 'Soria', comunidadAutonoma: 'Castilla y León' },
  '43': { codigo: '43', provincia: 'Tarragona', comunidadAutonoma: 'Cataluña' },
  '44': { codigo: '44', provincia: 'Teruel', comunidadAutonoma: 'Aragón' },
  '45': { codigo: '45', provincia: 'Toledo', comunidadAutonoma: 'Castilla-La Mancha' },
  '46': { codigo: '46', provincia: 'Valencia/València', comunidadAutonoma: 'Comunitat Valenciana' },
  '47': { codigo: '47', provincia: 'Valladolid', comunidadAutonoma: 'Castilla y León' },
  '48': { codigo: '48', provincia: 'Bizkaia', comunidadAutonoma: 'País Vasco' },
  '49': { codigo: '49', provincia: 'Zamora', comunidadAutonoma: 'Castilla y León' },
  '50': { codigo: '50', provincia: 'Zaragoza', comunidadAutonoma: 'Aragón' },
  '51': { codigo: '51', provincia: 'Ceuta', comunidadAutonoma: 'Ceuta' },
  '52': { codigo: '52', provincia: 'Melilla', comunidadAutonoma: 'Melilla' },
};

export function findProvinciaByCodigoMunicipio(codigoIne: string): ProvinciaMeta | undefined {
  return PROVINCIAS_INE[codigoIne.slice(0, 2)];
}
