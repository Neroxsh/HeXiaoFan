'use strict';
const APP_ID='wx0000000000000000';
const ENV_ID='example-env';
function config(env=process.env){
 return {appId:APP_ID,envId:ENV_ID,bucket:'hxf-private',ratingsEnabled:env.HXF_RATINGS_ENABLED==='1',activitiesEnabled:env.HXF_ACTIVITIES_ENABLED==='1'};
}
module.exports={config,APP_ID,ENV_ID};
