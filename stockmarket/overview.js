(function(){
'use strict';
const ranges={'1D':86400000,'1W':604800000,'1M':2592000000};
const get=id=>document.getElementById(id);
const trend=value=>value===null?'MarketFlat':value>0?'MarketUp':value<0?'MarketDown':'MarketFlat';
const round=value=>Math.round(value*100)/100;
function priceEvents(api,business,state){
    const events=[];
    for(const source of business.id===api.gi_id?api.giFranchises(state):[business]){
        for(const report of api.eligibleReports(source,true)){
            const at=Number(report.submittedAt);
            // Plot the original posting time, never the moderation time.
            if(Number.isFinite(at)&&at>0)events.push({at,id:String(source.id),profit:Number(report.revenue)-Number(report.expenses)});
        }
    }
    events.sort((a,b)=>a.at-b.at);
    const totals=new Map(),points=[];let price=0;
    for(let i=0;i<events.length;){
        const at=events[i].at;
        while(i<events.length&&events[i].at===at){
            const e=events[i++],t=totals.get(e.id)||{profit:0,count:0,price:0};
            price-=t.price;t.profit+=e.profit;t.count++;
            t.price=round(Math.max(0,t.profit+Math.max(0,t.profit/t.count)*api.earnings_multiple)/api.share_supply);
            price+=t.price;totals.set(e.id,t);
        }
        points.push({at,price:round(price)});
    }
    return points;
}
function buildOverview(api,state,now=Date.now()){
    const groups=new Map(),holdings=[],events=[];
    let invested=0,order_count=0,shares=0,priced_invested=0,known_value=0,unpriced=0;
    for(const order of state.shareOrders||[]){
        if(!api.ownOrder(order)||!['pending','settled','cancelled'].includes(order.status))continue;
        const id=String(order.businessId);if(!groups.has(id))groups.set(id,[]);groups.get(id).push(order);
    }
    for(const [id,orders] of groups){
        const active=api.businessById(id,state),archived=(state.archivedBusinesses||[]).find(b=>String(b.id)===id),business=active||archived||{id,name:'Delisted business',ticker:'—'};
        const pending_orders=orders.filter(o=>o.status==='pending'),price=active?api.currentPrice(active,state):null,t=api.shareTotals(pending_orders,price);
        const prices=active||archived?priceEvents(api,business,state):[],previous=prices.length>1?prices[prices.length-2].price:null;
        if(pending_orders.length){
            order_count+=pending_orders.length;invested+=t.spent;shares+=t.quantity;
            holdings.push({id,name:business.name,ticker:business.ticker,active:!!active,quantity:t.quantity,spent:t.spent,value:t.value,gain:t.gain,price,change:price===null||previous===null?null:round(price-previous)});
            if(price===null)unpriced++;else{priced_invested+=t.spent;known_value+=t.value;}
        }
        // Historical positions remain visible only during the time their orders were pending.
        // A closed order with an unknown closure time cannot reliably be reconstructed.
        const history_orders=orders.filter(order=>{
            const opened=Number(order.createdAt),closed=Number(order.updatedAt);
            return Number.isFinite(opened)&&opened>0&&opened<=now&&Number.isFinite(Number(order.quantity))&&Number(order.quantity)>0&&
                (order.status==='pending'?price!==null:closed>=opened&&closed<=now);
        });
        if(!history_orders.length)continue;
        for(const p of prices)if(p.at<=now)events.push({at:p.at,id,price:p.price,kind:0});
        for(const order of history_orders){
            const quantity=Number(order.quantity),quote=Number(order.unitPrice),cost=Number(order.total);
            const basis=Number.isFinite(cost)?cost:Number.isFinite(quote)?quantity*quote:0;
            events.push({at:Number(order.createdAt),id,quantity,quote,basis,kind:1});
            if(order.status!=='pending')events.push({at:Number(order.updatedAt),id,quantity,basis,kind:2});
        }
    }
    // Process all price changes, purchases and closures at a timestamp together.
    events.sort((a,b)=>a.at-b.at||a.kind-b.kind);
    const quantities=new Map(),prices=new Map(),points=[];let total=0,observed_position=false;
    let historical_basis=0,historical_shares=0,historical_orders=0;
    for(let j=0;j<events.length;){
        const at=events[j].at;
        while(j<events.length&&events[j].at===at){
            const e=events[j++],quantity=quantities.get(e.id)||0,old_price=prices.get(e.id);
            if(e.kind===0){total+=quantity*(e.price-(old_price??e.price));prices.set(e.id,e.price);}
            else if(e.kind===1){const quote=old_price??(Number.isFinite(e.quote)?e.quote:0);prices.set(e.id,quote);quantities.set(e.id,quantity+e.quantity);total+=e.quantity*quote;historical_basis+=e.basis;historical_shares+=e.quantity;historical_orders++;observed_position=true;}
            else{const removed=Math.min(quantity,e.quantity);quantities.set(e.id,quantity-removed);total-=removed*(old_price??0);historical_basis-=e.basis;historical_shares-=removed;historical_orders--;}
        }
        if(observed_position){
            const value=round(Math.max(0,total)),count=[...quantities.values()].filter(q=>q>0).length;
            const snapshot={known_value:value,invested:round(Math.max(0,historical_basis)),priced_invested:round(Math.max(0,historical_basis)),shares:Math.max(0,historical_shares),order_count:Math.max(0,historical_orders),count,unpriced:0};
            const previous=points.at(-1);
            if(!previous||previous.value!==value||count>0||previous.snapshot.order_count!==snapshot.order_count)points.push({at,value,snapshot});
        }
    }
    const current=round(known_value);
    if((points.length||holdings.length>unpriced)&&(!points.length||points[points.length-1].value!==current))points.push({at:now,value:current,snapshot:{known_value:current,invested,priced_invested,shares,order_count,count:holdings.length,unpriced}});
    return {holdings:holdings.sort((a,b)=>(b.value??-1)-(a.value??-1)||String(a.ticker).localeCompare(String(b.ticker))),invested,order_count,shares,unpriced,known_value:current,priced_invested,points,now};
}
function candlesFor(points,now,range){
    if(!points.length)return {candles:[],interval:0};
    const start=ranges[range]?now-ranges[range]:Math.min(points[0].at,now-60000);
    let prior=null;const selected=[];
    for(const p of points){if(p.at<start)prior=p;else if(p.at<=now)selected.push(p);}
    if(!selected.length)return {candles:[],interval:0};
    // A prior observation supplies the opening value, not an extra candle.
    const candles=[];let last=prior?prior.value:selected[0].value;
    for(const p of selected){
        const previous=candles.at(-1);
        if(previous&&previous.at===p.at){
            previous.high=Math.max(previous.high,p.value);previous.low=Math.min(previous.low,p.value);previous.close=p.value;previous.snapshot=p.snapshot;
        }else candles.push({at:p.at,open:last,high:Math.max(last,p.value),low:Math.min(last,p.value),close:p.value,carry:!!p.carry,snapshot:p.snapshot});
        last=p.value;
    }
    // Keep only actual observations, ordered by posting/transaction time.
    return {candles,interval:0,start,end:now};
}
// Event-index axis: every observation has the same horizontal spacing regardless of date.
function eventLayout(count,left,right){
    const width=Math.max(1,right-left);
    const step=Math.min(24,width/Math.max(1,count));
    return {step,x:index=>left+step*(index+.5)};
}
class PortfolioOverview{
    constructor(api){
        this.Api=api;this.Range='ALL';this.Chart='candles';this.Open=false;this.Data=null;this.Key='';this.Account=null;this.LastValue=null;this.SelectedAt=null;this.ResetInspection=null;
        get('overview-toggle').onclick=()=>this.Toggle(!this.Open);
        for(const b of document.querySelectorAll('#view-overview [data-range],#view-overview [data-chart]')){
            b.setAttribute('aria-pressed',String(b.classList.contains('active')));
            b.onclick=()=>{
                this.ClearInspection();
                if(b.dataset.range)this.Range=b.dataset.range;else this.Chart=b.dataset.chart;
                for(const option of document.querySelectorAll('#view-overview [data-range],#view-overview [data-chart]')){
                    const active=option.dataset.range?option.dataset.range===this.Range:option.dataset.chart===this.Chart;
                    option.classList.toggle('active',active);option.setAttribute('aria-pressed',String(active));
                }
                this.Draw();
            };
        }
        document.addEventListener('pointerdown',event=>{if(this.SelectedAt!==null&&!get('overview-chart').contains(event.target))this.ClearInspection();});
        document.addEventListener('visibilitychange',()=>{if(document.hidden)this.ClearInspection();});
        if(typeof ResizeObserver!=='undefined')new ResizeObserver(()=>this.Draw()).observe(get('overview-chart'));
        else window.addEventListener('resize',()=>this.Draw());
    }
    Signed(value){return (value>0?'+':value<0?'−':'')+this.Api.money(Math.abs(value));}
    Enter(){const view=get('view-overview');view.classList.remove('enter');void view.offsetWidth;view.classList.add('enter');this.Key='';this.SelectedAt=null;this.Render();}
    Toggle(open){this.Open=open;get('overview-toggle').setAttribute('aria-expanded',String(open));const panel=get('overview-details');panel.classList.toggle('open',open);panel.inert=!open;}
    Render(){
        const api=this.Api,status=api.getStatus(),user=api.account(),key=user?String(user.id??user.username):null;
        if(key!==this.Account){this.Account=key;this.Key='';this.LastValue=null;this.SelectedAt=null;this.ResetInspection=null;this.Toggle(false);}
        const empty=get('overview-empty'),content=get('overview-content');
        if(!user||!status.loaded){content.hidden=true;empty.hidden=false;empty.textContent=!user?'Sign in through Settings to view your stock portfolio.':status.error?'Could not connect to the Stock Market. Retrying…':'Loading your portfolio…';this.Data=null;this.SelectedAt=null;this.ResetInspection=null;return;}
        empty.hidden=true;content.hidden=false;
        const live=get('overview-live');live.dataset.status=status.error?'error':status.last_sync?'live':'loading';
        live.textContent=status.error?'Connection lost · retrying':status.last_sync?'Live · '+new Date(status.last_sync).toLocaleTimeString():'Connecting…';
        const d=this.Data=buildOverview(api,api.getState());
        const selected=this.SelectedAt===null?null:d.points.find(p=>p.at===this.SelectedAt);
        if(!selected)this.SelectedAt=null;
        this.ShowSummary(selected?.snapshot||d,selected?selected.at:null);
        get('overview-note').textContent=(d.unpriced?d.unpriced+' holding(s) have no current price and are excluded from the graph and known value. ':'')+'Pending shares × approved simulated prices. Settled (sold) and cancelled shares are removed from the current portfolio; past positions remain on the historical graph until their recorded closing time. History uses original report posting order (approved reports only), with equal spacing between observations and no empty time gaps, and current GLHM membership. Hover or select a chart observation to inspect its reconstructed historical portfolio summary. The holdings list below always shows current holdings. Purchases and sales change total value independently of investment gains.';
        get('overview-holdings-label').textContent='Current holdings ('+d.holdings.length+')';this.Holdings(d.holdings);this.Draw();
    }
    ShowSummary(d,at=null){
        if(!d)return;
        const api=this.Api,historical=at!==null,count=d.count??d.holdings.length,has_priced=count>d.unpriced;
        const value=get('overview-value'),next=has_priced||!count?api.money(d.known_value):'—';
        get('overview-label').textContent=(historical?'Historical ':'')+(d.unpriced?'known portfolio value':'total portfolio value');
        get('overview-history-date').hidden=!historical;
        get('overview-history-date').textContent=historical?new Date(at).toLocaleString()+' · Historical snapshot':'';
        if(this.LastValue!==next){
            value.textContent=next;value.classList.remove('flash');
            if(!historical&&this.LastValue!==null){void value.offsetWidth;value.classList.add('flash');}
            this.LastValue=next;
        }
        const difference=round(d.known_value-d.priced_invested),gain=get('overview-gain');
        gain.className='PortfolioGain '+trend(has_priced?difference:null);
        gain.textContent=has_priced?this.Signed(difference)+(d.priced_invested>0?' ('+(difference>0?'+':'')+(difference/d.priced_invested*100).toFixed(2)+'%)':'')+' unrealized '+(difference<0?'loss':'gain'):count?'Valuation unavailable':'No pending shares held';
        get('overview-invested').textContent=api.money(d.invested);
        get('overview-count').textContent=count.toLocaleString();
        get('overview-shares').textContent=d.shares.toLocaleString();
        get('overview-pending').textContent=d.order_count.toLocaleString();
    }
    ClearInspection(){
        this.SelectedAt=null;
        if(this.ResetInspection)this.ResetInspection();
        else if(this.Data)this.ShowSummary(this.Data);
    }
    Holdings(holdings){
        const host=get('overview-holdings'),signature=JSON.stringify(holdings);
        if(host.dataset.signature===signature)return;host.dataset.signature=signature;host.replaceChildren();
        if(!holdings.length){const msg=document.createElement('div');msg.className='Empty';msg.textContent='No pending shares held. Sold and cancelled orders appear in My Shares history.';host.append(msg);return;}
        const header=document.createElement('div');header.className='PortfolioRow header';
        for(const title of ['Stock','Shares','Price / share','Current value','Gain / loss','Trend']){const col=document.createElement('span');col.textContent=title;header.append(col);}host.append(header);
        for(const h of holdings){
            const row=document.createElement('div');row.className='PortfolioRow';
            const name=document.createElement('button');name.type='button';name.textContent=h.ticker||'—';name.disabled=!h.active;
            const sub=document.createElement('small');sub.textContent=h.name+(h.active?'':' · Delisted');name.append(sub);name.onclick=()=>this.Api.openBusinessDetail(h.id);row.append(name);
            const cell=(label,value,cls='')=>{const col=document.createElement('div');col.className='PortfolioCell '+cls;const caption=document.createElement('small');caption.textContent=label;col.append(caption,document.createTextNode(value));row.append(col);};
            cell('Shares',h.quantity.toLocaleString());cell('Price / share',this.Api.priceLabel(h.price));cell('Current value',this.Api.priceLabel(h.value));cell('Gain / loss',h.gain===null?'—':this.Signed(h.gain),trend(h.gain));
            const direction=document.createElement('div');direction.className='PortfolioTrend '+trend(h.change);
            const icon=document.createElement('span');icon.className='material-symbols-outlined';icon.textContent=h.change===null?'help_outline':h.change>0?'trending_up':h.change<0?'trending_down':'trending_flat';
            const label=h.change===null?'No comparison':h.change>0?'Up':h.change<0?'Down':'Stalling';
            direction.append(icon,document.createTextNode(' '+label+(h.change===null||h.change===0?'':' '+this.Signed(h.change))));direction.title='Change since previous approved price observation';row.append(direction);host.append(row);
        }
    }
    Draw(){
        const host=get('overview-chart');if(!this.Data||!this.Api.getStatus().visible||host.clientWidth<20)return;
        const width=host.clientWidth,height=host.clientHeight,{candles,interval,start,end}=candlesFor(this.Data.points,this.Data.now,this.Range);
        const key=JSON.stringify([width,height,this.Range,this.Chart,candles]);if(key===this.Key)return;this.Key=key;this.ResetInspection=null;host.replaceChildren();
        const readout=get('overview-readout');
        if(!candles.length){this.ClearInspection();const empty=document.createElement('div');empty.className='Empty';empty.textContent='No report or transaction activity in this period. Select a wider date range to view earlier observations.';host.append(empty);get('overview-interval').textContent='';readout.textContent='No price history available.';return;}
        get('overview-interval').textContent='· '+(this.Chart==='candles'?'Report / transaction candles':'Event history')+' · '+candles.length+' observations';
        const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');svg.setAttribute('viewBox','0 0 '+width+' '+height);svg.setAttribute('role','img');svg.setAttribute('aria-label','Portfolio value history; use left and right arrow keys to inspect candles');svg.setAttribute('tabindex','0');
        const left=10,right=width-82,top=17,bottom=height-30,plot_width=right-left,plot_height=bottom-top;
        let low=Math.min(...candles.map(c=>c.low)),high=Math.max(...candles.map(c=>c.high));
        const padding=Math.max((high-low)*.12,Math.abs(high)*.008,.01);low=Math.max(0,low-padding);high+=padding;
        const {step,x}=eventLayout(candles.length,left,right),y=v=>bottom-(v-low)/(high-low)*plot_height;
        const el=(tag,attrs,text)=>{const node=document.createElementNS(ns,tag);for(const [k,v] of Object.entries(attrs))node.setAttribute(k,String(v));if(text!==undefined)node.textContent=text;svg.append(node);return node;};
        const axis=v=>'$'+Number(v).toLocaleString(undefined,{notation:Math.abs(v)>=100000?'compact':'standard',maximumFractionDigits:Math.abs(v)<1?3:2});
        for(let i=0;i<=5;i++){const v=high-(high-low)*i/5,yy=y(v);el('line',{x1:left,y1:yy,x2:right,y2:yy,stroke:'#e6e9ed'});el('text',{x:right+7,y:yy+4,fill:'#596373'},axis(v));}
        const span=candles.at(-1).at-candles[0].at;
        const label_stride=Math.max(1,Math.ceil(82/step));
        const label_indices=[];
        for(let j=0;j<candles.length;j+=label_stride)label_indices.push(j);
        if(candles.length>1&&candles.length-1-label_indices.at(-1)>=label_stride*.8)label_indices.push(candles.length-1);
        for(const j of label_indices){
            const xx=x(j),at=candles[j].at;
            el('line',{x1:xx,y1:top,x2:xx,y2:bottom,stroke:'#edf0f3'});
            el('text',{x:xx,y:bottom+17,fill:'#657080','text-anchor':j===0?'start':xx>right-44?'end':'middle','font-size':10},new Date(at).toLocaleString(undefined,span<86400000?{hour:'2-digit',minute:'2-digit'}:{month:'short',day:'numeric'}));
        }
        el('line',{x1:right,y1:top,x2:right,y2:bottom,stroke:'#cdd1d9'});
        const body_width=Math.min(13,step*.7);
        if(this.Chart==='candles'){
            for(const [j,c] of candles.entries()){const xx=x(j),color=c.close>c.open?'#008f7b':c.close<c.open?'#d54750':'#85919b';el('line',{x1:xx,y1:y(c.high),x2:xx,y2:y(c.low),stroke:color});el('rect',{x:xx-body_width/2,y:Math.min(y(c.open),y(c.close))-.5,width:body_width,height:Math.max(1.5,Math.abs(y(c.close)-y(c.open))),fill:color});}
        }else{let d='M '+x(0)+' '+y(candles[0].close);for(let j=1;j<candles.length;j++)d+=' L '+x(j)+' '+y(candles[j].close);el('path',{d,fill:'none',stroke:'#008f7b','stroke-width':1.8});for(const [j,c] of candles.entries())el('circle',{cx:x(j),cy:y(c.close),r:Math.min(2.5,step*.3),fill:'#008f7b'});}
        const latest=candles.at(-1),yy=y(latest.close);
        el('line',{x1:left,y1:yy,x2:right,y2:yy,stroke:'#008f7b','stroke-dasharray':'3 4'});
        el('rect',{x:right,y:yy-10,width:82,height:20,fill:'#008f7b'});el('text',{x:right+41,y:yy+4,fill:'#fff','text-anchor':'middle'},axis(latest.close));
        const cv=el('line',{x1:0,y1:top,x2:0,y2:bottom,stroke:'#7c8796','stroke-dasharray':'4 3',visibility:'hidden','pointer-events':'none'}),ch=el('line',{x1:left,y1:0,x2:right,y2:0,stroke:'#7c8796','stroke-dasharray':'4 3',visibility:'hidden','pointer-events':'none'});
        let selected=candles.length-1;const money=this.Api.money;
        const inspect=(index,show=true)=>{
            selected=Math.max(0,Math.min(candles.length-1,index));
            const c=candles[selected],xx=x(selected),yy=y(c.close);
            cv.setAttribute('x1',xx);cv.setAttribute('x2',xx);ch.setAttribute('y1',yy);ch.setAttribute('y2',yy);
            cv.setAttribute('visibility',show?'visible':'hidden');ch.setAttribute('visibility',show?'visible':'hidden');
            readout.textContent=new Date(c.at).toLocaleString()+' · O '+money(c.open)+'  H '+money(c.high)+'  L '+money(c.low)+'  C '+money(c.close);
            this.SelectedAt=show?c.at:null;
            this.ShowSummary(show&&c.snapshot?c.snapshot:this.Data,show&&c.snapshot?c.at:null);
        };
        const pointer=e=>{
            const rect=svg.getBoundingClientRect(),xx=(e.clientX-rect.left)*width/rect.width;
            if(xx<left||xx>Math.min(right,x(candles.length-1)+step/2)){inspect(candles.length-1,false);return;}
            inspect(Math.round((xx-x(0))/step));
        };
        this.ResetInspection=()=>inspect(candles.length-1,false);
        svg.addEventListener('pointermove',pointer);svg.addEventListener('pointerdown',pointer);
        svg.addEventListener('pointerleave',e=>{if(e.pointerType!=='touch')this.ClearInspection();});
        svg.addEventListener('pointercancel',()=>this.ClearInspection());
        svg.addEventListener('keydown',e=>{
            if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();inspect(selected+(e.key==='ArrowLeft'?-1:1));}
            else if(e.key==='Escape'){e.preventDefault();this.ClearInspection();}
        });
        svg.addEventListener('blur',()=>this.ClearInspection());
        host.append(svg);
        const retained=this.SelectedAt===null?-1:candles.findIndex(c=>c.at===this.SelectedAt);
        if(retained>=0)inspect(retained);else this.ClearInspection();
    }
}
window.PortfolioOverview=PortfolioOverview;
})();