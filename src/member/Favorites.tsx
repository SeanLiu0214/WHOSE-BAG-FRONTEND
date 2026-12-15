import {createContext,useContext,useEffect,useRef,useState,type ReactNode} from 'react';
import {useMember} from './MemberAuth';
import {hasPreviewSession,readPreview,writePreview} from './preview';
import {isPages,pageHref} from '../deployment';

function useFavoriteStore(){
  const auth=useMember(), memberId=auth?.result?.member?.id;
  const api=auth?.favoritesApi;
  const [state,setState]=useState<{owner?:string;ids:string[];error?:boolean;ready?:boolean}>({ids:readPreview<string[]>('favorites',[])});
  const [loading,setLoading]=useState(false);
  const pending=useRef(false), generation=useRef(0);
  useEffect(()=>{
    const cancel=()=>{generation.current++;pending.current=false;};
    if(memberId&&api)void reload();
    else {cancel();setLoading(false);setState({ids:readPreview<string[]>('favorites',[])});}
    return cancel;
  },[memberId,api]);
  async function run(change?:{id:string;saved:boolean}){
    if(!memberId||!api||pending.current)return;
    pending.current=true;setLoading(true);
    const version=++generation.current;
    try{
      const ids=await api(change);
      if(version===generation.current)setState({owner:memberId,ids,ready:true});
    } catch{
      if(version===generation.current)setState(old=>({owner:memberId,ids:old.owner===memberId?old.ids:[],ready:old.owner===memberId&&old.ready,error:true}));
    }finally{
      if(version===generation.current){pending.current=false;setLoading(false);}
    }
  }
  function reload(){void run();}
  const ids=state.owner===memberId?state.ids:[];
  function toggle(id:string){
    if(isPages){location.assign(pageHref('/account'));return;}
    if(memberId){void run({id,saved:!ids.includes(id)});return;}
    if(!hasPreviewSession()){
      location.assign('/login?next='+encodeURIComponent(location.pathname+location.search));
      return;
    }
    const next=ids.includes(id)?ids.filter(item=>item!==id):[...ids,id];
    writePreview('favorites',next);setState({ids:next});
  }
  return {ids,toggle,reload,ready:state.owner===memberId&&state.ready,loading:loading||Boolean(memberId&&state.owner!==memberId),error:state.owner===memberId&&state.error};
}
const FavoritesContext=createContext<ReturnType<typeof useFavoriteStore>|null>(null);
export function FavoritesProvider({children}:{children:ReactNode}){
  return <FavoritesContext.Provider value={useFavoriteStore()}>{children}</FavoritesContext.Provider>;
}
export function useFavorites(){
  const favorites=useContext(FavoritesContext);
  if(!favorites)throw new Error('Missing FavoritesProvider');
  return favorites;
}
