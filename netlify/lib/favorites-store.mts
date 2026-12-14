import type postgres from 'postgres';
import {ApiError} from './api-error.mts';
import {uuid} from './request-input.mts';

export async function memberFavorites(sql:ReturnType<typeof postgres>,memberId:string,body:Record<string,unknown>|null){
  return sql.begin(async tx=>{
    await tx`select set_config('whosebag.member_id', ${memberId}, true)`;
    if(body){
      if(!uuid(body.id)||typeof body.saved!=='boolean')throw new ApiError(400,'invalid_product');
      if(body.saved){
        const inserted=await tx`insert into whose_bag.member_product_favorites(member_id,product_id)
          select ${memberId},id from whose_bag.published_products where id=${body.id} on conflict do nothing`;
        if(!inserted.count) {
          const [previous]=await tx`select 1 from whose_bag.member_product_favorites where member_id=${memberId} and product_id=${body.id}`;
          if(!previous)throw new ApiError(404,'not_found');
        }
      } else await tx`delete from whose_bag.member_product_favorites where member_id=${memberId} and product_id=${body.id}`;
    }
    return (await tx`select product_id from whose_bag.member_product_favorites where member_id=${memberId} order by created_at desc`).map(row=>row.product_id);
  });
}
