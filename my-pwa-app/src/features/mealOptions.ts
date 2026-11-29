export function mealOptions(lines: string[]) {
  const options: { title: string; price?: string; dishes: string[] }[] = [];
  for (const line of lines) {
    const priced = line.match(/^(.*?)\s*[（(]\s*([\d,]+)\s*원?\s*[)）]$/);
    if (priced) options.push({title: priced[1], price: Number(priced[2].replaceAll(",", "")).toLocaleString("ko-KR") + "원", dishes: []});
    else {
      if (!options.length) options.push({title: "", dishes: []});
      options[options.length - 1].dishes.push(line);
    }
  }
  return options;
}
