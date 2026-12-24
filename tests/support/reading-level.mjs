// Flesch-Kincaid grade: 0.39 x words per sentence + 11.8 x syllables per word - 15.59.
// Syllables are estimated from vowel groups, as most online checkers do. Numbers count as one.
const OWN={every:2,something:2,area:3,video:3,videos:3,"you’ve":1,"we’ll":1,"that’s":1,"you’re":1,"it’s":1,"what’s":1,"i’m":1,moves:1,times:1,score:1};
export function syllables(word){
 const w=word.toLowerCase().replace(/[^a-z’]/g,"");
 if(!w)return 1;if(OWN[w])return OWN[w];
 const x=w.replace(/’.*/,"").replace(/(?:[^laeiouy]es|[^dt]ed|[^l]e)$/,m=>m.slice(0,m.endsWith("e")?-1:-2)).replace(/^y/,"");
 return Math.max(1,(x.match(/[aeiouy]+/g)||[]).length);
}
// blocks: each heading, line or list item. One without an end mark still reads as its own sentence.
export function grade(blocks){
 const sentences=blocks.flatMap(b=>b.split(/[.!?]+(?=\s|$)/)).map(x=>x.split(/[\s–-]+/).filter(w=>/[a-z0-9]/i.test(w))).filter(x=>x.length),words=sentences.flat();
 return words.length?0.39*words.length/sentences.length+11.8*words.reduce((n,w)=>n+syllables(w),0)/words.length-15.59:0;
}
