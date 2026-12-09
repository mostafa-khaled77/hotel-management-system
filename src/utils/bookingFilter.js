const bookingFilter = (query) => {
    const filter = {};
    if (query.status) {
        filter.status = {
            $in: query.status.split(',').map((status) => status.trim()),
        };
    }
    if (query.source) {
        filter.source = {
            $in: query.source.split(',').map((source) => source.trim()),
        };
    }
    if (query.room) {
        filter.room = query.room;
    }
    if (query.guest) {
        filter.guest = query.guest;
    }
    return filter;
};

module.exports = bookingFilter;
