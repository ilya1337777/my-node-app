module.exports = async (ctx, next) => {
  try {
    await next();
  } catch (err) {
    let status = err.status || 500;
    if (err.code === 'ER_DUP_ENTRY') status = 409;
    else if (err.code === 'ER_NO_REFERENCED_ROW' || err.code === 'ER_NO_REFERENCED_ROW_2') status = 400;
    else if (err.code === 'ECONNREFUSED') status = 503;
    ctx.status = status;
    ctx.body = { error: err.code || 'ERROR', message: err.message };
  }
};
