// Candidates must have already matched the same verified/normalized phone.
export function exactPhoneGroupContact(matches){
 if(!matches.length)return null;
 if(matches.length===1)return matches[0];
 const emailOf=c=>String(c.email||"").toLowerCase();
 const clients=matches.filter(c=>c.kind==="client"), client=clients[0];
 // An earlier unknown message may have made a placeholder. Now that a client
 // matches this exact current number, the placeholder isn't a second identity.
 // A named lead, a linked checkout, or a second client still can be.
 const group=clients.length===1?matches.filter(c=>c.kind!=="b2c"||Number(c.placeholder)!==1):matches;
 if(group.length===1)return group[0];
 const email=client?emailOf(client):emailOf(matches[0]);
 if(clients.length>1||!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email))return null;
 if(!group.every(c=>c===client||(["b2c","instagram"].includes(c.kind)&&emailOf(c)===email&&(!c.linked_client||c.linked_client===client?.id))))return null;
 // One stable checkout copy keeps the group visible to both the client and leads.
 return group.filter(c=>c.kind==="b2c").sort((a,b)=>a.id.localeCompare(b.id))[0]||client||null;
}
