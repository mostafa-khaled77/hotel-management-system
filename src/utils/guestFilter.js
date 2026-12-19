const escapeRegex = (value) => {
    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
};

const guestFilter = (query) => {
    const filter = {};
    if (query.search) {
        const searchTerm = escapeRegex(query.search);
        const searchRegex = new RegExp(searchTerm, 'i');
        filter.$or = [
            { firstName: searchRegex },
            { lastName: searchRegex },
            { email: searchRegex },
            { phone: searchRegex },
        ];
    }
    return filter;
};

module.exports = guestFilter;
