import {Check} from 'lucide-react';
import './cart.css';

const labels=['我的購物車','填寫資料','付款','完成訂購'];

export function CheckoutSteps({current}:{current:1|2|3|4}) {
  return <ol className="cart-steps" role="list" aria-label="結帳步驟">
    {labels.map((label,index)=>{
      const complete=index+1<current;
      return <li key={label} data-complete={complete||undefined} aria-current={index+1===current?'step':undefined}>
        <span className="cart-step-number" aria-hidden="true">{complete?<Check size={17}/>:index+1}</span>
        <span className="cart-step-label">{label}{complete&&<span className="checkout-sr-only">（已完成）</span>}</span>
      </li>;
    })}
  </ol>;
}
